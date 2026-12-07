using Dapper;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Messaging;

internal static class WhatsAppSenderLinks
{
    private const string Columns = """id, sender, source, state, requested_at AS "RequestedAt", changed_at AS "ChangedAt" """;
    private const string Latest = $"SELECT {Columns} FROM odonto.whatsapp_sender_links WHERE clinic_id=@clinic " +
        "ORDER BY requested_at DESC, id DESC LIMIT 1";

    internal static void Map(RouteGroupBuilder api)
    {
        var clinic = api.MapGroup("/clinic/whatsapp/sender-link");
        clinic.MapGet("", Get);
        clinic.MapPost("", Request);
        clinic.MapDelete("/{id:guid}", Detach);
        var operations = api.MapGroup("/operations/clinics/{clinicId:guid}/whatsapp/sender-link");
        operations.MapGet("", GetForOperations);
        operations.MapPost("/{id:guid}/verify", Verify);
        operations.MapPost("/{id:guid}/decision", Decide);
    }

    private static Task<SenderLink[]> Get(HttpContext http, ClinicData data) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            return (await db.QueryAsync<SenderLink>(Latest, new { clinic })).ToArray();
        });

    private static Task<SenderLink> Request(SenderLinkInput input, HttpContext http, ClinicData data, TimeProvider clock) =>
        data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            if (input.Sender is null || !input.Sender.StartsWith('+') ||
                WhatsAppQueue.NormalizeDestination(input.Sender) != input.Sender)
            {
                throw ApiException.Invalid("invalid_sender", "Informe o remetente em formato internacional.");
            }

            if (input.Source is not ("clinic_number" or "existing_twilio"))
            {
                throw ApiException.Invalid("invalid_sender_source", "Informe a origem do remetente.");
            }

            var existing = await db.QuerySingleOrDefaultAsync<SenderLink>($"""
                SELECT {Columns} FROM odonto.whatsapp_sender_links
                WHERE clinic_id=@clinic AND state IN ('pending', 'verified', 'approved') FOR UPDATE
                """, new { clinic }, tx);
            if (existing is not null)
            {
                if (existing.Sender == input.Sender && existing.Source == input.Source)
                {
                    return existing;
                }

                throw InvalidTransition();
            }

            var created = await db.QuerySingleAsync<SenderLink>($"""
                INSERT INTO odonto.whatsapp_sender_links (clinic_id, sender, source, requested_at, changed_at)
                VALUES (@clinic, @Sender, @Source, @now, @now) RETURNING {Columns}
                """, new { clinic, input.Sender, input.Source, now = clock.GetUtcNow() }, tx);
            await Audit.AddAsync(db, tx, actor, "whatsapp.sender_link.requested", created.Id, clinic);
            return created;
        });

    private static Task<IResult> Detach(Guid id, HttpContext http, ClinicData data, TimeProvider clock) =>
        data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var current = await Lock(db, tx, clinic, id);
            if (current.State != "detached")
            {
                await Transition(db, tx, actor, clinic, id, "detached", clock);
            }

            return TypedResults.NoContent();
        });

    private static async Task<SenderLink[]> GetForOperations(
        Guid clinicId, HttpContext http, SessionAccess sessions, NpgsqlDataSource database)
    {
        var actor = await sessions.RequireAsync(http);
        actor.RequireRole("operator");
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        return (await db.QueryAsync<SenderLink>(Latest, new { clinic = clinicId })).ToArray();
    }

    private static Task<SenderLink> Verify(
        Guid clinicId, Guid id, HttpContext http, SessionAccess sessions, NpgsqlDataSource database,
        IConfiguration configuration, TimeProvider clock) =>
        OperationsWrite(clinicId, id, http, sessions, database, async (db, tx, actor, current) =>
        {
            // This independent fixture is separate from the clinic request and all live channels.
            if (!string.Equals(configuration["WhatsApp:LinkFixtureClinicId"], clinicId.ToString("D"), StringComparison.OrdinalIgnoreCase) ||
                configuration["WhatsApp:LinkFixtureSender"] != current.Sender ||
                configuration["WhatsApp:LinkFixtureSource"] != current.Source)
            {
                throw ApiException.Conflict("sender_ownership_unverified", "A titularidade simulada não foi comprovada.");
            }

            return current.State switch
            {
                "pending" => await Transition(db, tx, actor, clinicId, id, "verified", clock),
                "verified" or "approved" => current,
                _ => throw InvalidTransition()
            };
        });

    private static Task<SenderLink> Decide(
        Guid clinicId, Guid id, SenderLinkDecision input, HttpContext http, SessionAccess sessions,
        NpgsqlDataSource database, TimeProvider clock) =>
        OperationsWrite(clinicId, id, http, sessions, database, async (db, tx, actor, current) =>
        {
            if (input.Decision is not ("approved" or "rejected"))
            {
                throw ApiException.Invalid("invalid_sender_link_decision", "Informe uma decisão válida.");
            }

            if (current.State == input.Decision)
            {
                return current;
            }

            if (current.State != "verified" && (current.State != "pending" || input.Decision != "rejected"))
            {
                throw InvalidTransition();
            }

            if (input.Decision == "approved")
            {
                await BillingEndpoints.RequirePaidAction(db, tx, clinicId);
            }
            return await Transition(db, tx, actor, clinicId, id, input.Decision, clock);
        });

    private static async Task<SenderLink> OperationsWrite(
        Guid clinicId, Guid id, HttpContext http, SessionAccess sessions, NpgsqlDataSource database,
        Func<NpgsqlConnection, NpgsqlTransaction, Actor, SenderLink, Task<SenderLink>> write)
    {
        var actor = await sessions.RequireAsync(http);
        actor.RequireRole("operator");
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var current = await Lock(db, tx, clinicId, id);
        try
        {
            var result = await write(db, tx, actor, current);
            await tx.CommitAsync(http.RequestAborted);
            return result;
        }
        catch (PostgresException error) when (error.ConstraintName == "whatsapp_sender_links_verified_sender")
        {
            throw ApiException.Conflict("sender_in_use", "O remetente já está vinculado.");
        }
    }

    private static async Task<SenderLink> Lock(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinic, Guid id) =>
        await db.QuerySingleOrDefaultAsync<SenderLink>($"""
            SELECT {Columns} FROM odonto.whatsapp_sender_links WHERE clinic_id=@clinic AND id=@id FOR UPDATE
            """, new { clinic, id }, tx) ?? throw ApiException.NotFound();

    private static async Task<SenderLink> Transition(
        NpgsqlConnection db, NpgsqlTransaction tx, Actor actor, Guid clinic, Guid id, string state, TimeProvider clock)
    {
        var changed = await db.QuerySingleAsync<SenderLink>($"""
            UPDATE odonto.whatsapp_sender_links SET state=@state, changed_at=@now WHERE clinic_id=@clinic AND id=@id
            RETURNING {Columns}
            """, new { clinic, id, state, now = clock.GetUtcNow() }, tx);
        await Audit.AddAsync(db, tx, actor, "whatsapp.sender_link." + state, id, clinic);
        return changed;
    }

    private static ApiException InvalidTransition() =>
        ApiException.Conflict("sender_link_state", "O estado atual do vínculo não permite esta operação.");

    internal sealed record SenderLink(Guid Id, string Sender, string Source, string State,
        DateTime RequestedAt, DateTime ChangedAt);
    internal sealed record SenderLinkInput(string? Sender, string? Source);
    internal sealed record SenderLinkDecision(string? Decision);
}
