using Dapper;
using Npgsql;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Billing;

internal static class PlanUpgrades
{
    private const string Route = "/clinic/billing/plan-upgrade";
    private const string Columns = """checkout_id AS "CheckoutId",plan,offer_version AS "OfferVersion",amount_cents AS "AmountCents",site_monthly_cents AS "SiteMonthlyCents",state""";

    internal static void Map(RouteGroupBuilder api)
    {
        api.MapGet(Route, Read).Produces<PlanUpgradeView>().Produces(204);
        api.MapPost(Route, Request).Produces<PlanUpgradeView>();
    }

    private static async Task<IResult> Read(HttpContext http, ClinicData data)
    {
        var row = await data.Read(http, (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            return db.QueryFirstOrDefaultAsync<PlanUpgradeView>("SELECT " + Columns +
                " FROM odonto.checkout_plan_upgrades WHERE clinic_id=@clinic ORDER BY requested_at DESC LIMIT 1", new { clinic });
        });
        return row is null ? TypedResults.NoContent() : TypedResults.Ok(row);
    }

    private static async Task<PlanUpgradeView> Request(PlanUpgradeInput input, HttpContext http, SessionAccess sessions,
        NpgsqlDataSource source, IHostEnvironment environment, IConfiguration config, MercadoPagoTest provider, TimeProvider clock)
    {
        var actor = await sessions.RequireAsync(http);
        actor.RequireRole("admin");
        var clinic = actor.RequireClinic();
        if (!Checkout.IsProviderMode(Checkout.Mode(environment, config)))
        {
            throw ApiException.Conflict("plan_upgrade_unavailable", "A mudança de preço recorrente está indisponível neste ambiente.");
        }

        var token = http.RequestAborted;
        await using var db = await source.OpenConnectionAsync(token);
        await using var tx = await db.BeginTransactionAsync(token);
        var subscription = await BillingEndpoints.Get(db, clinic, tx, locked: true);
        if (subscription.IsDemonstration)
        {
            throw ApiException.Conflict("plan_upgrade_requires_checkout", "Contrate um plano para sair da cortesia.");
        }

        var checkout = await Checkout.ForClinic(db, tx, clinic, input.CheckoutId) ?? throw ApiException.NotFound();
        var existing = await Find(db, tx, input.CheckoutId);
        if (checkout.State != "approved" || string.IsNullOrWhiteSpace(checkout.ProviderId) ||
            checkout.Plan != subscription.Plan || await db.QuerySingleAsync<bool>("""
                SELECT EXISTS(SELECT 1 FROM odonto.checkout_cancellation_requests WHERE checkout_id=@CheckoutId)
                """, new { input.CheckoutId }, tx))
        {
            throw ApiException.Conflict("plan_upgrade_unavailable", "A assinatura atual não pode ser alterada.");
        }

        var newPlan = BillingRules.For(input.Plan ?? "clinic").Code;
        var site = SiteAmount(checkout.SiteMonthlyCents, input.IncludeSite);
        if (existing is { State: "applied" })
        {
            if (existing.Plan == newPlan && existing.SiteMonthlyCents == site)
            {
                return existing;
            }
            existing = null;
        }
        if ((newPlan == "solo" && checkout.Plan != "solo") || (newPlan == checkout.Plan && site == checkout.SiteMonthlyCents))
        {
            throw ApiException.Conflict("plan_upgrade_unavailable", "Escolha um plano superior ou inclua o adicional Site.");
        }
        var amount = CheckoutOffer.AmountCents(newPlan, input.OfferVersion) + site.GetValueOrDefault();
        if (existing is not null &&
            (existing.OfferVersion != input.OfferVersion || existing.Plan != newPlan || existing.SiteMonthlyCents != site))
        {
            throw ApiException.Conflict("offer_changed", "Confira o valor já confirmado para esta mudança de plano.");
        }

        var upgrade = existing ?? await db.QuerySingleAsync<PlanUpgradeView>("""
            INSERT INTO odonto.checkout_plan_upgrades
                (checkout_id,clinic_id,plan,offer_version,amount_cents,site_monthly_cents,state,requested_at)
            VALUES (@CheckoutId,@clinic,@newPlan,@OfferVersion,@amount,@site,'pending',@now)
            ON CONFLICT (checkout_id) DO UPDATE SET plan=@newPlan,offer_version=@OfferVersion,amount_cents=@amount,
                site_monthly_cents=@site,state='pending',requested_at=@now,applied_at=NULL
            WHERE odonto.checkout_plan_upgrades.state='applied' RETURNING
            """ + " " + Columns, new { input.CheckoutId, clinic, newPlan, input.OfferVersion, amount, site, now = clock.GetUtcNow() }, tx);
        if (existing is null)
        {
            await Audit.AddAsync(db, tx, actor, "billing.plan_upgrade.requested", input.CheckoutId);
        }
        await tx.CommitAsync(token);

        await using var providerTx = await db.BeginTransactionAsync(CancellationToken.None);
        await BillingEndpoints.Get(db, clinic, providerTx, locked: true);
        var latest = await db.QuerySingleAsync<PlanUpgradeView>("SELECT " + Columns +
            " FROM odonto.checkout_plan_upgrades WHERE checkout_id=@CheckoutId", new { upgrade.CheckoutId }, providerTx);
        if (latest.State is "applied" or "scheduled")
        {
            return latest;
        }

        string state;
        try
        {
            state = await provider.ApplyUpgrade(checkout, amount, token) ? "scheduled" : "review";
        }
        catch (Exception error) when (error is HttpRequestException or OperationCanceledException or System.Text.Json.JsonException or ApiException)
        {
            state = "review";
        }

        await db.ExecuteAsync("""
            UPDATE odonto.checkout_plan_upgrades SET state=@state WHERE checkout_id=@CheckoutId
              AND state NOT IN ('applied','scheduled')
            """, new { input.CheckoutId, state }, providerTx);
        await providerTx.CommitAsync(CancellationToken.None);
        return latest with { State = state };
    }

    internal static Task<PlanUpgradeView?> Find(NpgsqlConnection db, NpgsqlTransaction? tx, Guid id) =>
        db.QuerySingleOrDefaultAsync<PlanUpgradeView>("SELECT " + Columns +
            " FROM odonto.checkout_plan_upgrades WHERE checkout_id=@id", new { id }, tx);

    internal static int? SiteAmount(int? existing, bool? requested) =>
        existing ?? (requested == true ? CommercialQuote.SiteMonthlyCents : null);

    internal static async Task<CheckoutRecord> ApplyPayment(NpgsqlConnection db, NpgsqlTransaction tx,
        CheckoutRecord attempt, PlanUpgradeView pending, DateTimeOffset now)
    {
        await db.ExecuteAsync("""
            UPDATE odonto.checkout_attempts SET plan=@Plan,amount_cents=@AmountCents,offer_version=@OfferVersion,
                site_monthly_cents=@SiteMonthlyCents WHERE id=@CheckoutId;
            UPDATE odonto.checkout_plan_upgrades SET state='applied',applied_at=@now WHERE checkout_id=@CheckoutId
            """, new { pending.CheckoutId, pending.Plan, pending.AmountCents, pending.OfferVersion, pending.SiteMonthlyCents, now }, tx);
        return attempt with
        {
            Plan = pending.Plan,
            AmountCents = pending.AmountCents,
            OfferVersion = pending.OfferVersion,
            SiteMonthlyCents = pending.SiteMonthlyCents
        };
    }
}

internal sealed record PlanUpgradeInput(Guid CheckoutId, int OfferVersion, string? Plan = null, bool? IncludeSite = null);
internal sealed record PlanUpgradeView(Guid CheckoutId, string Plan, int OfferVersion, int AmountCents, int? SiteMonthlyCents, string State);
