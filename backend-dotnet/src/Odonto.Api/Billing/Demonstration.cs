using Dapper;
using Npgsql;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Billing;

internal static class Demonstration
{
    internal static void Map(RouteGroupBuilder api)
    {
        api.MapPut("/operations/clinics/{clinicId:guid}/demonstration", Grant)
            .Produces<DemonstrationView>();
        api.MapDelete("/operations/clinics/{clinicId:guid}/demonstration", Revoke);
    }

    private static async Task<IResult> Grant(
        Guid clinicId, DemonstrationInput input, HttpContext http, SessionAccess access,
        IConfiguration configuration, NpgsqlDataSource database, TimeProvider clock)
    {
        var actor = await RequireOperator(clinicId, http, access, configuration);
        var plan = BillingRules.For(input.Plan).Code;
        var reason = Input.Required(input.Reason, "motivo", 300);
        var coupon = input.CouponCode?.Trim().ToUpperInvariant();
        if (coupon is not (null or "CORTESIA30"))
        {
            throw ApiException.Invalid("invalid_access_coupon", "Cupom de acesso inválido.");
        }
        var now = clock.GetUtcNow();
        var expires = coupon is null ? now.AddHours(24) : now.AddDays(30);
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var changed = await db.ExecuteAsync("""
            UPDATE odonto.subscriptions s SET is_demonstration=true
            FROM odonto.clinics c WHERE s.clinic_id=@clinicId AND c.id=s.clinic_id AND c.state='active'
            AND NOT EXISTS (SELECT 1 FROM odonto.checkout_attempts a WHERE a.clinic_id=s.clinic_id)
            """, new { clinicId }, tx);
        if (changed != 1)
        {
            throw ApiException.NotFound();
        }

        var granted = await db.ExecuteAsync("""
            INSERT INTO odonto.demonstration_grants
                (clinic_id,plan,starts_at,expires_at,reason,changed_by,coupon_code)
            VALUES (@clinicId,@plan,@now,@expires,@reason,@Id,@coupon)
            ON CONFLICT (clinic_id) DO UPDATE SET
                plan=excluded.plan, starts_at=excluded.starts_at, expires_at=excluded.expires_at,
                reason=excluded.reason, changed_by=excluded.changed_by, revoked_at=NULL, coupon_code=excluded.coupon_code
            WHERE odonto.demonstration_grants.coupon_code IS NULL
            """, new { clinicId, plan, now, expires, reason, actor.Id, coupon }, tx);
        if (granted == 0)
        {
            throw ApiException.Conflict("access_coupon_already_used", "A clínica já recebeu o cupom de acesso.");
        }
        await Audit.AddAsync(db, tx, actor, coupon is null ? "demonstration.granted" : "billing.coupon.redeemed", clinicId, clinicId);
        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.Ok(new DemonstrationView(plan, expires));
    }

    private static async Task<IResult> Revoke(
        Guid clinicId, HttpContext http, SessionAccess access, IConfiguration configuration,
        NpgsqlDataSource database, TimeProvider clock)
    {
        var actor = await RequireOperator(clinicId, http, access, configuration);
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        // Serialize with entitlement checks and grant changes, using the subscription row first.
        var subscription = await BillingEndpoints.Get(db, clinicId, tx, locked: true);
        if (!subscription.IsDemonstration)
        {
            throw ApiException.NotFound();
        }

        var changed = await db.ExecuteAsync("""
            UPDATE odonto.demonstration_grants SET revoked_at=@now
            WHERE clinic_id=@clinicId AND revoked_at IS NULL
            """, new { clinicId, now = clock.GetUtcNow() }, tx);
        if (changed == 1)
        {
            await Audit.AddAsync(db, tx, actor, "demonstration.revoked", clinicId, clinicId);
        }

        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.NoContent();
    }

    private static async Task<Actor> RequireOperator(
        Guid clinicId, HttpContext http, SessionAccess access, IConfiguration configuration)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("operator");
        if (!IsConfiguredClinic(configuration, clinicId))
        {
            throw ApiException.NotFound();
        }

        return actor;
    }

    internal static bool IsConfiguredClinic(IConfiguration configuration, Guid clinicId) =>
        configuration.GetValue<Guid?>("App:DemoClinicId") is { } configured && configured == clinicId;
}

internal sealed record DemonstrationInput(string? Plan, string? Reason, string? CouponCode = null);
internal sealed record DemonstrationView(string Plan, DateTimeOffset ExpiresAt);
