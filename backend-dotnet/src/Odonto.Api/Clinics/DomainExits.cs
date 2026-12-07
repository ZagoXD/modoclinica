using Dapper;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static class DomainExits
{
    private const string Columns = """
        id, hostname, kind, requested_at AS "RequestedAt", completed_at AS "CompletedAt", registrar_reference AS "RegistrarReference"
        """;

    internal static void Map(RouteGroupBuilder api)
    {
        const string clinic = "/clinic/site/exits";
        const string operation = "/operations/clinics/{clinicId:guid}/site/exits";
        api.MapGet(clinic, List).Produces<DomainExitView[]>();
        api.MapPost(clinic, Begin).Produces<DomainExitView>();
        api.MapGet(operation, ListForOperation).Produces<DomainExitView[]>();
        api.MapPost(operation + "/{id:guid}/complete", Complete).Produces<DomainExitView>();
    }

    private static Task<DomainExitView[]> List(HttpContext http, ClinicData data) =>
        data.Read(http, (db, actor, clinicId) =>
        {
            actor.RequireRole("admin");
            return History(db, clinicId);
        });

    private static async Task<DomainExitView[]> ListForOperation(
        Guid clinicId, HttpContext http, SessionAccess access, NpgsqlDataSource database)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("operator");
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        return await History(db, clinicId);
    }

    private static async Task<DomainExitView> Begin(
        DomainExitInput input, HttpContext http, SessionAccess access, NpgsqlDataSource database, TimeProvider clock)
    {
        var actor = await access.RequireAsync(http);
        var clinicId = actor.RequireClinic();
        actor.RequireRole("admin");
        if (input.Id == Guid.Empty || input.Kind is not ("transfer" or "closure"))
        {
            throw ApiException.Invalid("invalid_domain_exit", "Informe a operação de saída de domínio.");
        }

        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        await BillingEndpoints.Get(db, clinicId, tx, locked: true);
        var existing = await Find(db, tx, clinicId, input.Id);
        if (existing is not null)
        {
            if (existing.Kind != input.Kind)
            {
                throw ApiException.Conflict("domain_exit_conflict", "A referência identifica outro pedido.");
            }

            return View(existing);
        }

        await RequireNoPending(db, tx, clinicId);
        var requestedAt = clock.GetUtcNow();
        var exit = await db.QuerySingleOrDefaultAsync<Exit>("""
            INSERT INTO odonto.domain_exits (id, clinic_id, hostname, kind, requested_at, requested_by, published, previous_publication, published_at)
            SELECT @Id,s.clinic_id,s.hostname,@Kind,@requestedAt,@actorId,s.published,s.previous_publication,s.published_at
            FROM odonto.clinic_sites s WHERE s.clinic_id=@clinicId AND s.hostname IS NOT NULL
            ON CONFLICT (id) DO NOTHING RETURNING
            """ + " " + Columns, new { input.Id, input.Kind, clinicId, requestedAt, actorId = actor.Id }, tx)
            ?? throw ApiException.Conflict("domain_exit_unavailable", "Confira o domínio vinculado e a referência do pedido.");

        await db.ExecuteAsync("""
            UPDATE odonto.clinic_sites SET verified_at=NULL WHERE clinic_id=@clinicId
            """, new { clinicId }, tx);
        await Audit.AddAsync(db, tx, actor, "site.domain_exit.requested", exit.Id, clinicId);
        await tx.CommitAsync(http.RequestAborted);
        return View(exit);
    }

    private static async Task<DomainExitView> Complete(
        Guid clinicId, Guid id, DomainExitCompletion input, HttpContext http, SessionAccess access,
        NpgsqlDataSource database, TimeProvider clock)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("operator");
        var reference = Input.Required(input.RegistrarReference, "referência da operação no registrador", 120);
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        await BillingEndpoints.Get(db, clinicId, tx, locked: true);
        var current = await Find(db, tx, clinicId, id) ?? throw ApiException.NotFound();
        if (current.CompletedAt is not null)
        {
            if (current.RegistrarReference != reference)
            {
                throw ApiException.Conflict("domain_exit_conflict", "A saída já foi concluída com outra referência.");
            }

            return View(current);
        }

        var released = await db.ExecuteAsync("""
            UPDATE odonto.clinic_sites SET hostname=NULL, verified_at=NULL, published=NULL, previous_publication=NULL, published_at=NULL
            WHERE clinic_id=@clinicId AND hostname=@Hostname AND verified_at IS NULL
            """, new { clinicId, current.Hostname }, tx);
        if (released != 1)
        {
            throw ApiException.Conflict("domain_exit_conflict", "Confira o vínculo suspenso antes de concluir a saída.");
        }

        var completedAt = clock.GetUtcNow();
        var result = await db.QuerySingleAsync<Exit>("""
            UPDATE odonto.domain_exits SET completed_at=@completedAt,completed_by=@actorId,registrar_reference=@reference
            WHERE clinic_id=@clinicId AND id=@id RETURNING
            """ + " " + Columns, new { clinicId, id, completedAt, actorId = actor.Id, reference }, tx);
        await Audit.AddAsync(db, tx, actor, "site.domain_exit.completed", result.Id, clinicId);
        await tx.CommitAsync(http.RequestAborted);
        return View(result);
    }

    internal static async Task RequireNoPending(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinicId)
    {
        if (await db.QuerySingleAsync<bool>("""
            SELECT EXISTS (SELECT 1 FROM odonto.domain_exits WHERE clinic_id=@clinicId AND completed_at IS NULL)
            """, new { clinicId }, tx))
        {
            throw ApiException.Conflict("domain_exit_pending", "Conclua o pedido de saída antes de vincular outro domínio.");
        }
    }

    private static Task<Exit?> Find(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinicId, Guid id) =>
        db.QuerySingleOrDefaultAsync<Exit>("SELECT " + Columns + """
             FROM odonto.domain_exits WHERE clinic_id=@clinicId AND id=@id
            """, new { clinicId, id }, tx);

    private static async Task<DomainExitView[]> History(NpgsqlConnection db, Guid clinicId)
    {
        var entries = await db.QueryAsync<Exit>("SELECT " + Columns + """
             FROM odonto.domain_exits WHERE clinic_id=@clinicId ORDER BY requested_at DESC,id LIMIT 50
            """, new { clinicId });
        return entries.Select(View).ToArray();
    }

    private static DomainExitView View(Exit exit) =>
        new(exit.Id, exit.Hostname, exit.Kind, exit.RequestedAt, exit.CompletedAt);

    private sealed record Exit(Guid Id, string Hostname, string Kind, DateTime RequestedAt, DateTime? CompletedAt, string? RegistrarReference);
}

internal sealed record DomainExitInput(Guid Id, string? Kind);
internal sealed record DomainExitCompletion(string? RegistrarReference);
internal sealed record DomainExitView(Guid Id, string Hostname, string Kind, DateTime RequestedAt, DateTime? CompletedAt);
