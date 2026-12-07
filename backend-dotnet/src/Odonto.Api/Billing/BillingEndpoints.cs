using System.Text.Json.Serialization;
using Dapper;
using Npgsql;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Billing;

internal static class BillingEndpoints
{
    internal static void MapBilling(this RouteGroupBuilder api, bool simulationEnabled)
    {
        api.MapGet("/plans", () => TypedResults.Ok(new[] { BillingRules.Solo, BillingRules.Clinic }));
        api.MapGet("/clinic/subscription", Read);
        if (simulationEnabled)
        {
            api.MapPut("/operations/clinics/{clinicId:guid}/subscription", Simulate).Produces<SubscriptionView>();
        }
    }

    internal static async Task<Plan> RequireOperational(
        NpgsqlConnection db, NpgsqlTransaction tx, Guid clinicId, TimeProvider clock)
    {
        var subscription = await Get(db, clinicId, tx, locked: true);
        if (!State(subscription, clock).CanOperate)
        {
            throw ApiException.Conflict("subscription_suspended", "A clínica está em modo de leitura.");
        }

        return EffectivePlan(subscription);
    }

    internal static DateOnly Today(TimeProvider clock, string zone)
    {
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(
            clock.GetUtcNow(), TimeZoneInfo.FindSystemTimeZoneById(zone)).DateTime);
    }

    private static async Task<IResult> Read(
        HttpContext http, SessionAccess access, NpgsqlDataSource dataSource, TimeProvider clock,
        IWebHostEnvironment environment, IConfiguration configuration)
    {
        var actor = await access.RequireAsync(http);
        var clinicId = actor.RequireClinic();
        await using var db = await dataSource.OpenConnectionAsync(http.RequestAborted);
        var subscription = await Get(db, clinicId);
        var mode = Checkout.Mode(environment, configuration);
        return actor.Role == "admin"
            ? TypedResults.Ok(View(subscription, clock, mode != "disabled", Checkout.CardPublicKey(mode, configuration), mode == "live"))
            : TypedResults.Ok(State(subscription, clock));
    }

    private static async Task<IResult> Simulate(
        Guid clinicId, BillingSimulation input, HttpContext http, SessionAccess access,
        NpgsqlDataSource dataSource, TimeProvider clock, IWebHostEnvironment environment, IConfiguration configuration)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("operator");
        var plan = BillingRules.For(input.Plan);
        if (input.EventId == Guid.Empty || input.Sequence < 1)
        {
            throw ApiException.Invalid("invalid_event", "Informe um identificador e uma sequência positiva.");
        }

        await using var db = await dataSource.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var current = await Get(db, clinicId, tx, locked: true);
        var checkoutAvailable = Checkout.Mode(environment, configuration) != "disabled";
        if (current.IsDemonstration)
        {
            throw ApiException.Conflict("demonstration_billing_disabled", "A clínica de demonstração não gera cobrança.");
        }
        var seen = await db.QuerySingleOrDefaultAsync<OldEvent>("""
            SELECT sequence, plan, overdue_since::timestamp AS "OverdueSince"
            FROM odonto.billing_events WHERE clinic_id = @clinicId AND event_id = @EventId
            """, new { clinicId, input.EventId }, tx);
        if (seen is not null)
        {
            if (seen.Sequence != input.Sequence || seen.Plan != plan.Code ||
                AsDate(seen.OverdueSince) != input.OverdueSince)
            {
                throw ApiException.Conflict("event_conflict", "Este evento já existe com outro conteúdo.");
            }

            return TypedResults.Ok(View(current, clock, checkoutAvailable));
        }

        if (input.Sequence <= current.LastSequence)
        {
            return TypedResults.Ok(View(current, clock, checkoutAvailable));
        }

        var overdueAt = input.OverdueSince?.ToDateTime(TimeOnly.MinValue);
        var overdueText = input.OverdueSince?.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        await db.ExecuteAsync("""
            INSERT INTO odonto.billing_events (clinic_id, event_id, sequence, plan, overdue_since)
            VALUES (@clinicId, @EventId, @Sequence, @code, CAST(@overdueText AS date));
            UPDATE odonto.subscriptions SET plan = @code, overdue_since = CAST(@overdueText AS date), last_sequence = @Sequence
            WHERE clinic_id = @clinicId;
            """, new { clinicId, input.EventId, input.Sequence, plan.Code, overdueText }, tx);
        await Audit.AddAsync(db, tx, actor, "billing.simulated", input.EventId, clinicId);
        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.Ok(View(current with { Plan = plan.Code, OverdueSince = overdueAt }, clock, checkoutAvailable));
    }

    internal static SubscriptionView View(Subscription subscription, TimeProvider clock, bool checkoutAvailable,
        string? cardPublicKey = null, bool live = false) =>
        new(EffectivePlan(subscription), State(subscription, clock), AsDate(subscription.OverdueSince))
        {
            CheckoutAvailable = checkoutAvailable && Checkout.CanOfferCheckout(subscription) ? true : null,
            CardPublicKey = Checkout.CanOfferCheckout(subscription) ? cardPublicKey : null,
            LiveCheckout = live && Checkout.CanOfferCheckout(subscription) ? true : null
        };

    private static Plan EffectivePlan(Subscription subscription) =>
        BillingRules.For(subscription.IsDemonstration ? subscription.DemonstrationPlan ?? subscription.Plan : subscription.Plan);

    internal static BillingState State(Subscription subscription, TimeProvider clock)
    {
        if (!subscription.IsDemonstration)
        {
            return subscription.TestPaidUntil is { } paid
                ? BillingRules.State(DateOnly.FromDateTime(paid), Today(clock, BillingCalendar.ProviderTimeZone))
                : BillingRules.State(AsDate(subscription.OverdueSince), Today(clock, subscription.TimeZone));
        }

        var active = HasActiveDemonstration(subscription, clock.GetUtcNow());
        return new(active ? "demonstration" : "suspended", 0, active, !active || subscription.CouponCode is null)
        {
            DemonstrationExpiresAt = subscription.DemonstrationExpiresAt,
            AccessCoupon = subscription.CouponCode
        };
    }

    private static DateOnly? AsDate(DateTime? value) =>
        value is { } date ? DateOnly.FromDateTime(date) : null;

    internal static bool HasActiveDemonstration(Subscription subscription, DateTimeOffset now) =>
        subscription.IsDemonstration && subscription.DemonstrationExpiresAt > now.UtcDateTime;

    internal static bool RequiresPaidUpgrade(Subscription subscription) =>
        subscription.IsDemonstration && subscription.CouponCode is not null;

    internal static async Task RequirePaidAction(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinicId)
    {
        if (RequiresPaidUpgrade(await Get(db, clinicId, tx, locked: true)))
        {
            throw ApiException.Conflict("billing_upgrade_required", "Assine um plano no painel para concluir esta operação.");
        }
    }

    internal static bool HasPaidSite(Subscription subscription, DateTimeOffset now) =>
        !subscription.IsDemonstration && subscription.TestSitePaidUntil is { } paid &&
        BillingRules.State(DateOnly.FromDateTime(paid), BillingCalendar.LocalDate(now)).CanOperate;

    internal static async Task<Subscription> Get(
        NpgsqlConnection db, Guid clinicId, NpgsqlTransaction? tx = null, bool locked = false)
    {
        var command = """
            SELECT s.plan, s.overdue_since::timestamp AS "OverdueSince", s.last_sequence AS "LastSequence",
                   c.time_zone AS "TimeZone", s.is_demonstration AS "IsDemonstration",
                   d.plan AS "DemonstrationPlan", CASE WHEN d.revoked_at IS NULL
                      THEN d.expires_at END AS "DemonstrationExpiresAt",
                   s.test_paid_until::timestamp AS "TestPaidUntil",
                   s.test_site_paid_until::timestamp AS "TestSitePaidUntil", d.coupon_code AS "CouponCode"
            FROM odonto.subscriptions s
            JOIN odonto.clinics c ON c.id = s.clinic_id
            LEFT JOIN odonto.demonstration_grants d ON d.clinic_id = s.clinic_id
            WHERE s.clinic_id = @clinicId
            """;
        if (locked)
        {
            command += " FOR UPDATE OF s";
        }

        return await db.QuerySingleOrDefaultAsync<Subscription>(command, new { clinicId }, tx)
            ?? throw ApiException.NotFound();
    }

    internal sealed record Subscription(string Plan, DateTime? OverdueSince, long LastSequence, string TimeZone,
        bool IsDemonstration, string? DemonstrationPlan, DateTime? DemonstrationExpiresAt, DateTime? TestPaidUntil,
        DateTime? TestSitePaidUntil = null, string? CouponCode = null);
    private sealed record OldEvent(long Sequence, string Plan, DateTime? OverdueSince);
}

internal sealed record BillingSimulation(Guid EventId, long Sequence, string? Plan, DateOnly? OverdueSince);
internal sealed record SubscriptionView(Plan Plan, BillingState State, DateOnly? OverdueSince)
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? CheckoutAvailable { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? CardPublicKey { get; init; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? LiveCheckout { get; init; }
}
