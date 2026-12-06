using System.Text.RegularExpressions;
using Dapper;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Messaging;

internal static partial class WhatsAppQuotaEndpoints
{
    private const string Quota = """
        SELECT c.id, c.starts_at AS "StartsAt", c.ends_at AS "EndsAt", c.capacity, a.paused,
            count(*) FILTER (WHERE r.state IN ('held','accepted'))::integer AS "Reserved",
            count(*) FILTER (WHERE r.state='held')::integer AS "PendingReview",
            count(*) FILTER (WHERE r.state='accepted')::integer AS "Accepted"
        FROM odonto.whatsapp_quota_cycles c JOIN odonto.whatsapp_quota_accounts a USING (clinic_id)
        LEFT JOIN odonto.whatsapp_quota_reservations r ON r.clinic_id=c.clinic_id AND r.cycle_id=c.id
        WHERE c.clinic_id=@clinic AND c.starts_at<=@now AND @now<c.ends_at
        GROUP BY c.clinic_id,c.id,a.paused
        """;

    internal static void Map(RouteGroupBuilder api)
    {
        api.MapGet("/clinic/whatsapp/quota", Clinic);
        var operations = api.MapGroup("/operations/clinics/{clinicId:guid}/whatsapp/quota");
        operations.MapPut("/account", Account);
        operations.MapPut("/cycles/{cycleId:guid}", OpenCycle);
        operations.MapGet("/cycles/{cycleId:guid}", Report);
        operations.MapPut("/cycles/{cycleId:guid}/deliveries/{jobId:long}", Reconcile);
    }

    private static Task<QuotaSnapshot[]> Clinic(HttpContext http, ClinicData data, TimeProvider clock) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            actor.RequireRole("admin", "reception");
            return (await db.QueryAsync<QuotaSnapshot>(Quota, new { clinic, now = clock.GetUtcNow() })).ToArray();
        });

    private static Task<IResult> Account(
        Guid clinicId, AccountInput input, HttpContext http, SessionAccess sessions,
        NpgsqlDataSource database) =>
        Operation(clinicId, http, sessions, database, async (db, tx, actor) =>
        {
            if (input.Subaccount is null || !FixtureSubaccount().IsMatch(input.Subaccount))
            {
                throw ApiException.Invalid("quota_subaccount", "Informe uma subconta do simulador.");
            }

            var current = await db.QuerySingleOrDefaultAsync<string>("""
                SELECT subaccount FROM odonto.whatsapp_quota_accounts WHERE clinic_id=@clinicId FOR UPDATE
                """, new { clinicId }, tx);
            if (current is not null && current != input.Subaccount)
            {
                throw ApiException.Conflict("quota_subaccount", "A clínica já tem uma subconta vinculada.");
            }

            var changed = await db.ExecuteAsync("""
                INSERT INTO odonto.whatsapp_quota_accounts (clinic_id,subaccount,paused)
                VALUES (@clinicId,@Subaccount,@Paused)
                ON CONFLICT (clinic_id) DO UPDATE SET paused=excluded.paused
                WHERE odonto.whatsapp_quota_accounts.paused<>excluded.paused
                """, new { clinicId, input.Subaccount, input.Paused }, tx);
            if (changed != 0)
            {
                await Audit.AddAsync(db, tx, actor, "whatsapp.quota.account", clinicId, clinicId);
            }

            return TypedResults.NoContent();
        });

    private static Task<IResult> OpenCycle(
        Guid clinicId, Guid cycleId, CycleInput input, HttpContext http,
        SessionAccess sessions, NpgsqlDataSource database) =>
        Operation(clinicId, http, sessions, database, async (db, tx, actor) =>
        {
            var startsAt = input.StartsAt.UtcDateTime.AddTicks(-(input.StartsAt.Ticks % 10));
            var endsAt = input.EndsAt.UtcDateTime.AddTicks(-(input.EndsAt.Ticks % 10));
            if (cycleId == Guid.Empty || startsAt == default || endsAt <= startsAt || input.Capacity is < 1 or > 800)
            {
                throw ApiException.Invalid("quota_cycle", "Informe um período e uma franquia válidos.");
            }

            var current = await db.QuerySingleOrDefaultAsync<Cycle>("""
                SELECT starts_at AS "StartsAt",ends_at AS "EndsAt",capacity FROM odonto.whatsapp_quota_cycles
                WHERE clinic_id=@clinicId AND id=@cycleId FOR UPDATE
                """, new { clinicId, cycleId }, tx);
            if (current is not null)
            {
                if (current != new Cycle(startsAt, endsAt, input.Capacity))
                {
                    throw ApiException.Conflict("quota_cycle", "O ciclo já foi registrado com outra configuração.");
                }

                return TypedResults.NoContent();
            }

            await db.ExecuteAsync("""
                INSERT INTO odonto.whatsapp_quota_cycles (clinic_id,id,starts_at,ends_at,capacity)
                VALUES (@clinicId,@cycleId,@startsAt,@endsAt,@Capacity)
                """, new { clinicId, cycleId, startsAt, endsAt, input.Capacity }, tx);
            await Audit.AddAsync(db, tx, actor, "whatsapp.quota.cycle", cycleId, clinicId);
            return TypedResults.NoContent();
        });

    private static async Task<QuotaReport> Report(
        Guid clinicId, Guid cycleId, HttpContext http, SessionAccess sessions, NpgsqlDataSource database)
    {
        var actor = await sessions.RequireAsync(http);
        actor.RequireRole("operator");
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        return await db.QuerySingleOrDefaultAsync<QuotaReport>("""
            SELECT c.id,a.subaccount,a.paused,c.capacity,
                count(*) FILTER (WHERE r.state='held')::integer AS "PendingReview",
                count(*) FILTER (WHERE r.state='accepted')::integer AS "Accepted",
                count(*) FILTER (WHERE r.state='released')::integer AS "Released",
                count(*) FILTER (WHERE r.state<>'held' AND r.cost_microusd IS NULL)::integer AS "CostPending",
                COALESCE(sum(r.cost_microusd),0)::bigint AS "CostMicroUsd"
            FROM odonto.whatsapp_quota_cycles c JOIN odonto.whatsapp_quota_accounts a USING (clinic_id)
            LEFT JOIN odonto.whatsapp_quota_reservations r ON r.clinic_id=c.clinic_id AND r.cycle_id=c.id
            WHERE c.clinic_id=@clinicId AND c.id=@cycleId GROUP BY c.clinic_id,c.id,a.subaccount,a.paused
            """, new { clinicId, cycleId }) ?? throw ApiException.NotFound();
    }

    private static Task<IResult> Reconcile(
        Guid clinicId, Guid cycleId, long jobId, ReconciliationInput input, HttpContext http,
        SessionAccess sessions, NpgsqlDataSource database) =>
        Operation(clinicId, http, sessions, database, async (db, tx, actor) =>
        {
            if (input.State is not ("accepted" or "released") || input.CostMicroUsd is null or < 0 or > 100000000000 ||
                input.StatementRef is null || !FixtureSubaccount().IsMatch(input.StatementRef))
            {
                throw ApiException.Invalid("quota_reconciliation", "Informe o resultado, custo e referência sintética.");
            }

            var current = await db.QuerySingleOrDefaultAsync<Reservation>("""
                SELECT state,cost_microusd AS "CostMicroUsd",statement_ref AS "StatementRef"
                FROM odonto.whatsapp_quota_reservations
                WHERE clinic_id=@clinicId AND cycle_id=@cycleId AND job_id=@jobId
                FOR UPDATE
                """, new { clinicId, cycleId, jobId }, tx) ?? throw ApiException.NotFound();
            if (current == new Reservation(input.State, input.CostMicroUsd, input.StatementRef))
            {
                return TypedResults.NoContent();
            }

            if ((current.State != "held" && current.State != input.State) || current.CostMicroUsd is not null)
            {
                throw ApiException.Conflict("quota_reconciliation", "A reserva já tem outro resultado conciliado.");
            }

            await db.ExecuteAsync("""
                UPDATE odonto.whatsapp_quota_reservations SET state=@State,cost_microusd=@CostMicroUsd,statement_ref=@StatementRef
                WHERE clinic_id=@clinicId AND job_id=@jobId;
                UPDATE odonto.whatsapp_jobs SET state=CASE WHEN @State='accepted' THEN 'simulated' ELSE 'failed' END
                WHERE clinic_id=@clinicId AND id=@jobId AND state='review';
                """, new { clinicId, jobId, input.State, input.CostMicroUsd, input.StatementRef }, tx);
            await Audit.AddAsync(db, tx, actor, "whatsapp.quota.reconciled", cycleId, clinicId);
            return TypedResults.NoContent();
        });

    private static async Task<IResult> Operation(
        Guid clinic, HttpContext http, SessionAccess sessions, NpgsqlDataSource database,
        Func<NpgsqlConnection, NpgsqlTransaction, Actor, Task<IResult>> execute)
    {
        var actor = await sessions.RequireAsync(http);
        actor.RequireRole("operator");
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        await BillingEndpoints.Get(db, clinic, tx, locked: true);
        try
        {
            var result = await execute(db, tx, actor);
            await tx.CommitAsync(http.RequestAborted);
            return result;
        }
        catch (PostgresException error) when (error.SqlState is PostgresErrorCodes.ExclusionViolation or
            PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.ForeignKeyViolation)
        {
            throw ApiException.Conflict("quota_conflict", "A subconta ou o período conflita com a configuração atual.");
        }
    }

    [GeneratedRegex(@"^fixture-[a-z0-9-]{3,64}\z", RegexOptions.CultureInvariant)]
    private static partial Regex FixtureSubaccount();

    internal sealed record QuotaSnapshot(Guid Id, DateTime StartsAt, DateTime EndsAt, int Capacity, bool Paused,
        int Reserved, int PendingReview, int Accepted)
    {
        public int Available => Capacity - Reserved;
        public string Alert => Available == 0 ? "limit" : Reserved * 5 >= Capacity * 4 ? "near_limit" : "normal";
    }

    internal sealed record QuotaReport(Guid Id, string Subaccount, bool Paused, int Capacity, int PendingReview,
        int Accepted, int Released, int CostPending, long CostMicroUsd);
    internal sealed record AccountInput(string? Subaccount, bool Paused);
    internal sealed record CycleInput(DateTimeOffset StartsAt, DateTimeOffset EndsAt, int Capacity);
    internal sealed record ReconciliationInput(string? State, long? CostMicroUsd, string? StatementRef);
    private sealed record Reservation(string State, long? CostMicroUsd, string? StatementRef);
    private sealed record Cycle(DateTime StartsAt, DateTime EndsAt, int Capacity);
}
