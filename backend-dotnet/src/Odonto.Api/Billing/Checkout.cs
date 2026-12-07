using System.Globalization;
using System.Text.Json.Serialization;
using Dapper;
using Npgsql;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;
using Odonto.Api.Messaging;

namespace Odonto.Api.Billing;

internal static class Checkout
{
    private const string ClinicPath = "/clinic/billing";
    private const string Columns = """
        id, clinic_id AS "ClinicId", offer_version AS "OfferVersion", plan, amount_cents AS "AmountCents",
        payer_email AS "PayerEmail", state, provider_id AS "ProviderId", checkout_url AS "CheckoutUrl",
        site_monthly_cents AS "SiteMonthlyCents", card_form AS "CardForm", coupon_conversion AS "CouponConversion"
        """;

    internal static void Map(RouteGroupBuilder api, string mode)
    {
        BillingProfiles.Map(api);
        BillingHistory.Map(api);
        PlanUpgrades.Map(api);
        api.MapGet(ClinicPath + "/offers", () => TypedResults.Ok(CheckoutOffer.Catalog()));
        api.MapPost(ClinicPath + "/quote", (CommercialQuoteInput input, HttpContext http, ClinicData data) =>
        {
            return data.Read(http, async (db, actor, clinic) =>
            {
                actor.RequireRole("admin");
                var quote = CommercialQuote.Price(input);
                var subscription = await BillingEndpoints.Get(db, clinic);
                return quote with { CanStartTestCheckout = quote.CanStartTestCheckout && CanOfferCheckout(subscription) };
            });
        });
        api.MapGet(ClinicPath + "/checkout", async (
            HttpContext http, SessionAccess access, NpgsqlDataSource database) =>
        {
            var actor = await RequireAdmin(http, access);
            await using var db = await database.OpenConnectionAsync(http.RequestAborted);
            var item = await Latest(db, actor.RequireClinic(), IsProviderMode(mode));
            return item is null ? Results.NoContent() : Results.Ok(item);
        }).Produces<CheckoutView>();
        api.MapPost(ClinicPath + "/checkout", Start).Produces<CheckoutView>();
        api.MapPost(ClinicPath + "/checkouts/{id:guid}/cancel", RequestCancellation)
            .Produces<CheckoutCancellationView>(StatusCodes.Status202Accepted)
            .Produces<CheckoutCancellationView>();
        if (mode == "simulator")
        {
            api.MapPost("/operations/billing/checkouts/{id:guid}/simulate", Simulate).Produces<CheckoutView>();
        }
    }

    internal static string Mode(IHostEnvironment environment, IConfiguration configuration)
    {
        var requested = configuration["Billing:CheckoutMode"];
        if (environment.IsDevelopment() && requested is null or "simulator")
        {
            return "simulator";
        }

        if (requested == "test" && configuration["App:PublicOrigin"] == "https://dev.modoclinica.com")
        {
            return "test";
        }
        return !environment.IsDevelopment() && LiveConfigured(configuration) ? "live" : "disabled";
    }

    internal static bool LiveConfigured(IConfiguration configuration) =>
        configuration["Billing:CheckoutMode"] == "live" &&
        configuration["App:PublicOrigin"] == "https://modoclinica.com" &&
        configuration.GetValue<bool>("Billing:LiveEnabled") &&
        !string.IsNullOrWhiteSpace(configuration["Billing:LiveAccessToken"]) &&
        !string.IsNullOrWhiteSpace(configuration["Billing:LivePublicKey"]) &&
        !string.IsNullOrWhiteSpace(configuration["Billing:LiveWebhookSecret"]) &&
        long.TryParse(configuration["Billing:LiveSellerId"], out var id) && id > 0;

    internal static string? ProviderSetting(IConfiguration configuration, string name) =>
        configuration["Billing:" + (LiveConfigured(configuration) ? "Live" : "Test") + name];

    internal static bool IsProviderMode(string mode) => mode is "test" or "live";

    internal static bool CanOfferCheckout(BillingEndpoints.Subscription subscription) =>
        !subscription.IsDemonstration || BillingEndpoints.RequiresPaidUpgrade(subscription);

    internal static bool RejectsAttempt(BillingEndpoints.Subscription subscription, bool couponConversion) =>
        subscription.IsDemonstration && (!couponConversion || !BillingEndpoints.RequiresPaidUpgrade(subscription));

    internal static string? CardPublicKey(string mode, IConfiguration configuration) =>
        IsProviderMode(mode) && ProviderSetting(configuration, "PublicKey") is { Length: > 0 } key ? key : null;

    private static async Task<IResult> RequestCancellation(
        Guid id, HttpContext http, SessionAccess access, IConfiguration configuration,
        IWebHostEnvironment environment, NpgsqlDataSource database, TimeProvider clock)
    {
        var actor = await RequireAdmin(http, access);
        if (!IsProviderMode(Mode(environment, configuration)))
        {
            throw ApiException.NotFound();
        }

        var clinicId = actor.RequireClinic();
        var token = http.RequestAborted;
        await using var db = await database.OpenConnectionAsync(token);
        await using var tx = await db.BeginTransactionAsync(token);
        var subscription = await BillingEndpoints.Get(db, clinicId, tx, locked: true);
        var attempt = await ForClinic(db, tx, clinicId, id) ?? throw ApiException.NotFound();
        if (RejectsAttempt(subscription, attempt.CouponConversion))
        {
            throw ApiException.Conflict("demonstration_billing_disabled", "A clínica de demonstração não gera cobrança.");
        }

        if (attempt.State == "cancelled")
        {
            return TypedResults.Ok(new CheckoutCancellationView(id, "cancelled"));
        }
        if (attempt.State is not ("pending" or "approved") || string.IsNullOrWhiteSpace(attempt.ProviderId))
        {
            throw ApiException.Conflict("checkout_cancellation_unavailable", "Aguarde a confirmação do checkout antes de cancelar.");
        }
        if (await PlanUpgrades.Find(db, tx, id) is { State: "pending" or "review" })
        {
            throw ApiException.Conflict("checkout_upgrade_in_progress", "Confirme o resultado da alteração do plano antes de cancelar.");
        }

        var changed = await db.ExecuteAsync(new CommandDefinition("""
            INSERT INTO odonto.checkout_cancellation_requests (checkout_id,state,next_attempt_at)
            VALUES (@id,'pending',@now) ON CONFLICT (checkout_id) DO UPDATE
            SET state='pending',attempts=0,next_attempt_at=excluded.next_attempt_at
            WHERE odonto.checkout_cancellation_requests.state='review'
            """, new { id, now = clock.GetUtcNow() }, tx, cancellationToken: token));
        if (changed != 0)
        {
            await Audit.AddAsync(db, tx, actor, "billing.checkout.cancellation_requested", id);
        }

        await tx.CommitAsync(token);
        return TypedResults.Accepted("/api/v1" + ClinicPath + "/checkout", new CheckoutCancellationView(id, "pending"));
    }

    private static async Task<IResult> Start(
        CheckoutInput input, HttpContext http, SessionAccess access, NpgsqlDataSource database,
        IWebHostEnvironment environment, IConfiguration configuration, MercadoPagoTest provider, TimeProvider clock)
    {
        var actor = await RequireAdmin(http, access);
        var clinicId = actor.RequireClinic();
        if (input.Id == Guid.Empty)
        {
            throw ApiException.Invalid("invalid_checkout_id", "Informe um identificador de contratação.");
        }
        var hasSite = input.Addons is [CommercialQuote.SiteCode];
        if (input.Addons is { Length: > 0 } && !hasSite)
        {
            throw ApiException.Conflict("checkout_addons_unavailable", "Adicionais ainda precisam de aprovação antes de cobrar.");
        }

        var email = Input.Email(input.PayerEmail);
        var plan = BillingRules.For(input.Plan).Code;
        var mode = Mode(environment, configuration);
        var cardForm = input.CardToken is not null;
        if (cardForm && CardPublicKey(mode, configuration) is null)
        {
            throw ApiException.Invalid("checkout_card_form_unavailable", "O formulário de cartão está indisponível.");
        }
        if (input.CardToken is { } cardToken &&
            (cardToken.Length is < 16 or > 256 || cardToken.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('-' or '_'))))
        {
            throw ApiException.Invalid("invalid_checkout_card_token", "Gere um novo token no formulário de cartão.");
        }
        if (mode == "test" && !email.EndsWith("@testuser.com", StringComparison.Ordinal))
        {
            throw ApiException.Invalid("test_payer_required", "Use um endereço de comprador de teste do Mercado Pago.");
        }
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var subscription = await BillingEndpoints.Get(db, clinicId, tx, locked: true);
        var couponConversion = input.ConvertCoupon == true;
        if (RejectsAttempt(subscription, couponConversion))
        {
            throw ApiException.Conflict("demonstration_billing_disabled", "A clínica de demonstração não gera cobrança.");
        }

        var existing = await ForClinic(db, tx, clinicId, input.Id) ?? await db.QuerySingleOrDefaultAsync<CheckoutRecord>(
            "SELECT " + Columns + """
             FROM odonto.checkout_attempts WHERE clinic_id=@clinicId
             AND (state IN ('creating','pending','review') OR (state='approved' AND provider_id IS NOT NULL))
            """, new { clinicId }, tx);
        if (existing is not null)
        {
            if (existing.Plan != plan || existing.OfferVersion != input.OfferVersion ||
                existing.PayerEmail != email || existing.SiteMonthlyCents.HasValue != hasSite ||
                existing.CardForm != cardForm || existing.CouponConversion != couponConversion)
            {
                throw ApiException.Conflict("checkout_in_progress", "Já existe uma tentativa com outra oferta ou pagador.");
            }

            return TypedResults.Ok(ToView(existing));
        }

        int? site = hasSite ? CommercialQuote.SiteMonthlyCents : null;
        var amount = CheckoutOffer.AmountCents(plan, input.OfferVersion) + site.GetValueOrDefault();
        var state = mode == "simulator" ? "pending" : "creating";
        var created = await db.QuerySingleOrDefaultAsync<CheckoutRecord>("""
            INSERT INTO odonto.checkout_attempts
              (id,clinic_id,offer_version,plan,amount_cents,payer_email,state,created_at,site_monthly_cents,
                protected_billing_profile,reconcile_after,card_form,coupon_conversion)
            VALUES (@Id,@clinicId,@OfferVersion,@plan,@amount,@email,@state,@now,@site,
                (SELECT protected_profile FROM odonto.billing_profiles WHERE clinic_id=@clinicId),
                CASE WHEN @state='creating' THEN @now+interval '30 seconds' ELSE @now END,@cardForm,@couponConversion)
            ON CONFLICT DO NOTHING RETURNING
            """ + " " + Columns, new { input.Id, clinicId, input.OfferVersion, plan, amount, email, state, site, cardForm, couponConversion, now = clock.GetUtcNow() }, tx)
            ?? throw ApiException.Conflict("invalid_checkout_id", "Use um novo identificador de contratação.");
        await Audit.AddAsync(db, tx, actor, "billing.checkout.started", created.Id);
        await tx.CommitAsync(http.RequestAborted);
        if (mode == "simulator")
        {
            return TypedResults.Ok(ToView(created));
        }

        ProviderCheckout? hosted;
        try
        {
            hosted = await provider.Create(created, new Uri(configuration["App:PublicOrigin"]!), http.RequestAborted, input.CardToken);
        }
        catch (Exception error) when (error is HttpRequestException or OperationCanceledException or
            System.Text.Json.JsonException or ApiException)
        {
            hosted = null;
        }

        var update = created with
        {
            State = hosted?.Rejected == true ? "rejected" : hosted is null ? "review" : "pending",
            CheckoutUrl = hosted?.InitPoint,
            ProviderId = hosted?.Id
        };
        var stored = await db.QuerySingleOrDefaultAsync<CheckoutRecord>("""
            UPDATE odonto.checkout_attempts SET state=@State, checkout_url=@CheckoutUrl, provider_id=@ProviderId,
                reconcile_after=@reconcileAt
            WHERE id=@Id AND state='creating'
            RETURNING
            """ + " " + Columns, new { update.Id, update.State, update.CheckoutUrl, update.ProviderId, reconcileAt = clock.GetUtcNow() });
        var current = stored ?? await ByReference(db, null, created.Id) ?? throw ApiException.NotFound();
        return TypedResults.Ok(ToView(current));
    }

    private static async Task<IResult> Simulate(
        Guid id, CheckoutSimulation input, HttpContext http, SessionAccess access,
        IConfiguration configuration, NpgsqlDataSource database, MailOutbox mail, TimeProvider clock)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("operator");
        if (input.State is not ("approved" or "rejected" or "pending"))
        {
            throw ApiException.Invalid("invalid_payment_state", "Informe um resultado de teste válido.");
        }

        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var clinicId = await db.QuerySingleOrDefaultAsync<Guid?>(
            "SELECT clinic_id FROM odonto.checkout_attempts WHERE id=@id", new { id }, tx)
            ?? throw ApiException.NotFound();
        var subscription = await BillingEndpoints.Get(db, clinicId, tx, locked: true);
        var attempt = await ForClinic(db, tx, clinicId, id) ?? throw ApiException.NotFound();
        if (RejectsAttempt(subscription, attempt.CouponConversion))
        {
            throw ApiException.Conflict("demonstration_billing_disabled", "A clínica de demonstração não gera cobrança.");
        }

        if (attempt.State != "pending")
        {
            return TypedResults.Ok(ToView(attempt));
        }

        if (input.State == "approved")
        {
            var now = clock.GetUtcNow();
            await Approve(db, tx, attempt, "simulated:" + id, now, now, null, configuration, mail);
            await Audit.AddAsync(db, tx, actor, "billing.checkout.simulated", id, clinicId);
        }
        else if (input.State == "rejected")
        {
            await db.ExecuteAsync("UPDATE odonto.checkout_attempts SET state='rejected' WHERE id=@id", new { id }, tx);
        }

        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.Ok(ToView(attempt with { State = input.State }));
    }

    internal static async Task Approve(NpgsqlConnection db, NpgsqlTransaction tx, CheckoutRecord attempt,
        string reference, DateTimeOffset approvedAt, DateTimeOffset processedAt,
        DateOnly? scheduledDebit, IConfiguration configuration, MailOutbox mail)
    {
        var local = scheduledDebit ?? BillingCalendar.LocalDate(approvedAt);
        var competence = new DateOnly(local.Year, local.Month, 1);
        var competenceText = competence.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var paidUntil = scheduledDebit?.AddMonths(1).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var sitePaidUntil = attempt.SiteMonthlyCents.HasValue
            ? local.AddMonths(1).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : null;
        var updated = await db.ExecuteAsync("""
            INSERT INTO odonto.checkout_test_payments (reference,checkout_id,competence,approved_at,plan,amount_cents,site_monthly_cents)
            VALUES (@reference,@Id,CAST(@competenceText AS date),@approvedAt,@Plan,@AmountCents,@SiteMonthlyCents) ON CONFLICT DO NOTHING
            """, new
        {
            reference,
            attempt.Id,
            attempt.Plan,
            attempt.AmountCents,
            attempt.SiteMonthlyCents,
            competenceText,
            approvedAt = approvedAt.ToUniversalTime()
        }, tx);
        if (updated == 0)
        {
            return;
        }

        await db.ExecuteAsync("""
            UPDATE odonto.checkout_attempts SET state='approved' WHERE id=@Id;
            UPDATE odonto.demonstration_grants SET revoked_at=@processedAt
                WHERE clinic_id=@ClinicId AND coupon_code IS NOT NULL AND revoked_at IS NULL AND @CouponConversion;
            UPDATE odonto.subscriptions SET plan=@Plan, overdue_since=NULL, is_demonstration=false,
                test_paid_until=GREATEST(test_paid_until, CAST(@paidUntil AS date)),
                test_site_paid_until=GREATEST(test_site_paid_until, CAST(@sitePaidUntil AS date))
                WHERE clinic_id=@ClinicId AND (NOT is_demonstration OR @CouponConversion);
            """, new { attempt.Id, attempt.Plan, attempt.ClinicId, attempt.CouponConversion, processedAt, paidUntil, sitePaidUntil }, tx);
        var recipient = configuration["Billing:SimulationRecipient"];
        if (!LiveConfigured(configuration) && !string.IsNullOrWhiteSpace(recipient))
        {
            var amount = (attempt.AmountCents / 100m).ToString("C", CultureInfo.GetCultureInfo("pt-BR"));
            var body = FormattableString.Invariant(
                $"Sem valor fiscal. Referência de teste: {attempt.Id}. Competência: {competence:MM/yyyy}. Plano: {attempt.Plan}. Valor simulado: {amount}.");
            await mail.Enqueue(db, tx, recipient, "[SIMULAÇÃO] Nota fiscal de teste",
                body, processedAt, processedAt.AddHours(24));
        }
    }

    internal static Task<CheckoutRecord?> ByProviderId(NpgsqlConnection db, NpgsqlTransaction tx, string providerId) =>
        db.QuerySingleOrDefaultAsync<CheckoutRecord>("SELECT " + Columns +
            " FROM odonto.checkout_attempts WHERE provider_id=@providerId", new { providerId }, tx);

    internal static Task<CheckoutRecord?> ByReference(NpgsqlConnection db, NpgsqlTransaction? tx, Guid id) =>
        db.QuerySingleOrDefaultAsync<CheckoutRecord>("SELECT " + Columns +
            " FROM odonto.checkout_attempts WHERE id=@id", new { id }, tx);

    private static Task<CheckoutView?> Latest(NpgsqlConnection db, Guid clinicId, bool canCancel) =>
        db.QueryFirstOrDefaultAsync<CheckoutView>("""
            SELECT a.id,a.plan,a.amount_cents AS "AmountCents",a.state,a.checkout_url AS "CheckoutUrl",
                   CASE WHEN a.state='cancelled' AND r.state IS NOT NULL THEN 'cancelled' ELSE r.state END AS "CancellationState",
                   NULLIF(@canCancel AND a.provider_id IS NOT NULL AND a.state IN ('pending','approved')
                       AND (NOT s.is_demonstration OR a.coupon_conversion) AND r.state IS DISTINCT FROM 'pending',FALSE) AS "CanCancel",
                   NULLIF(@canCancel AND a.provider_id IS NOT NULL AND a.state='approved'
                       AND NOT s.is_demonstration AND r.state IS NULL,FALSE) AS "CanManagePayment",
                   a.site_monthly_cents AS "SiteMonthlyCents"
            FROM odonto.checkout_attempts a
            JOIN odonto.subscriptions s ON s.clinic_id=a.clinic_id
            LEFT JOIN odonto.checkout_cancellation_requests r ON r.checkout_id=a.id
            WHERE a.clinic_id=@clinicId ORDER BY a.created_at DESC,a.id DESC LIMIT 1
            """, new { clinicId, canCancel });

    internal static Task<CheckoutRecord?> ForClinic(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinicId, Guid id) =>
        db.QuerySingleOrDefaultAsync<CheckoutRecord>("SELECT " + Columns +
            " FROM odonto.checkout_attempts WHERE clinic_id=@clinicId AND id=@id", new { clinicId, id }, tx);

    private static async Task<Actor> RequireAdmin(HttpContext http, SessionAccess access)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("admin");
        return actor;
    }

    private static CheckoutView ToView(CheckoutRecord attempt) =>
        new(attempt.Id, attempt.Plan, attempt.AmountCents, attempt.State, attempt.CheckoutUrl, SiteMonthlyCents: attempt.SiteMonthlyCents);
}

internal sealed record CheckoutRecord(Guid Id, Guid ClinicId, int OfferVersion, string Plan,
    int AmountCents, string PayerEmail, string State, string? ProviderId, string? CheckoutUrl,
    int? SiteMonthlyCents = null, bool CardForm = false, bool CouponConversion = false);
internal sealed record CheckoutInput(Guid Id, string? Plan, int OfferVersion, string? PayerEmail,
    string[]? Addons = null, string? CardToken = null, bool? ConvertCoupon = null);
internal sealed record CheckoutSimulation(string? State);
internal sealed record CheckoutView(Guid Id, string Plan, int AmountCents, string State, string? CheckoutUrl,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? CancellationState = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? CanCancel = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? CanManagePayment = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? SiteMonthlyCents = null);
internal sealed record CheckoutCancellationView(Guid CheckoutId, string State);
