using Dapper;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Identity;

internal static class AccessManagement
{
    private const string UserColumns = """
        id, email, display_name AS "DisplayName", role, active, notes_access AS "NotesAccess",
        password_hash IS NULL AS "PendingInvite", dentist_id AS "DentistId"
        """;

    internal static void MapAccessManagement(this RouteGroupBuilder api, bool provisioningEnabled)
    {
        if (provisioningEnabled)
        {
            api.MapGet("/operations/clinics", Clinics).Produces<IEnumerable<ClinicItem>>();
            api.MapPost("/operations/clinics", Provision);
        }

        api.MapGet("/clinic/users", Users).Produces<IEnumerable<UserItem>>();
        api.MapPost("/clinic/users/invite", Invite);
        api.MapPost("/clinic/users/{id:guid}/reissue", Reissue);
        api.MapPut("/clinic/users/{id:guid}/active", SetActive);
        api.MapPut("/clinic/users/{id:guid}/notes-access", SetNotes);
    }

    private static async Task<IResult> Clinics(
        HttpContext http, SessionAccess access, NpgsqlDataSource database, int? offset)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("operator");
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        return TypedResults.Ok(await db.QueryAsync<ClinicItem>("""
            SELECT c.id, c.slug, c.name, c.state, s.plan FROM odonto.clinics c
            JOIN odonto.subscriptions s ON s.clinic_id = c.id ORDER BY c.name, c.id LIMIT 50 OFFSET @offset
            """, new { offset = Math.Max(0, offset ?? 0) }));
    }

    private static async Task<IResult> Provision(
        ProvisionClinic input, HttpContext http, SessionAccess access,
        NpgsqlDataSource database, AccountLinks links, TimeProvider clock)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("operator");
        var slug = Input.Required(input.Slug, "slug", 80).ToLowerInvariant();
        if (slug.StartsWith('-') || slug.EndsWith('-') ||
            slug.Any(value => !(char.IsAsciiLetterOrDigit(value) || value == '-')))
        {
            throw ApiException.Invalid("invalid_slug", "Use letras, números e hífens no identificador.");
        }

        var name = Input.Required(input.Name, "nome", 180);
        var code = BillingRules.For(input.Plan).Code;
        var email = Input.Email(input.AdminEmail);
        var admin = Input.Required(input.AdminName, "administrador", 180);
        var clinicId = Guid.NewGuid();
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var stored = await db.ExecuteAsync("""
            INSERT INTO odonto.clinics (id, slug, name) VALUES (@clinicId, @slug, @name)
            ON CONFLICT (slug) DO NOTHING
            """, new { clinicId, name, slug }, tx);
        if (stored != 1)
        {
            throw ApiException.Conflict("slug_exists", "Já existe uma clínica com esse identificador.");
        }

        await db.ExecuteAsync("INSERT INTO odonto.subscriptions (clinic_id, plan) VALUES (@clinicId, @code)",
            new { clinicId, code }, tx);
        var userId = await CreateInvite(db, tx, links, clinicId, email, admin, "admin", clock.GetUtcNow());
        await Audit.AddAsync(db, tx, actor, "clinic.provisioned", clinicId, clinicId);
        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.Json(new { id = clinicId, adminId = userId }, statusCode: 201);
    }

    private static async Task<IResult> Users(
        HttpContext http, SessionAccess access, NpgsqlDataSource database, int? offset)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("admin");
        var clinicId = actor.RequireClinic();
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        return TypedResults.Ok(await db.QueryAsync<UserItem>($"""
            SELECT {UserColumns} FROM odonto.users
            WHERE clinic_id = @clinicId ORDER BY display_name, id LIMIT 50 OFFSET @offset
            """, new { clinicId, offset = Math.Max(0, offset ?? 0) }));
    }

    private static async Task<IResult> Invite(
        InviteUser input, HttpContext http, SessionAccess access,
        NpgsqlDataSource database, AccountLinks links, TimeProvider clock)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("admin");
        var clinicId = actor.RequireClinic();
        var email = Input.Email(input.Email);
        var name = Input.Required(input.Name, "nome", 180);
        if (input.Role is not ("reception" or "admin"))
        {
            throw ApiException.Invalid("invalid_role", "Selecione recepção ou administrador.");
        }

        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var plan = await BillingEndpoints.RequireOperational(db, tx, clinicId, clock);
        await CheckLogins(db, tx, clinicId, plan);
        var userId = await CreateInvite(db, tx, links, clinicId, email, name, input.Role, clock.GetUtcNow());
        await Audit.AddAsync(db, tx, actor, "users.invited", userId);
        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.Json(new { id = userId }, statusCode: 201);
    }

    private static async Task<Guid> CreateInvite(
        NpgsqlConnection db, NpgsqlTransaction tx, AccountLinks links,
        Guid clinicId, string email, string name, string role, DateTimeOffset now)
    {
        var id = Guid.NewGuid();
        var created = await db.ExecuteAsync("""
            INSERT INTO odonto.users (id, clinic_id, email, display_name, role)
            VALUES (@id, @clinicId, @email, @name, @role)
            ON CONFLICT (email) DO NOTHING
            """, new { id, clinicId, email, name, role }, tx);
        if (created != 1)
        {
            throw ApiException.Conflict("invite_conflict", "O convite não pôde ser emitido para este endereço.");
        }

        await links.Issue(db, tx, id, email, "invite", now);
        return id;
    }

    private static async Task<IResult> Reissue(
        Guid id, HttpContext http, SessionAccess access, NpgsqlDataSource database,
        AccountLinks links, TimeProvider clock)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("admin");
        var clinicId = actor.RequireClinic();
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        await BillingEndpoints.RequireOperational(db, tx, clinicId, clock);
        var user = await GetUser(db, tx, clinicId, id);
        if (!user.PendingInvite || !user.Active)
        {
            throw ApiException.Conflict("invite_unavailable", "Não há convite pendente para esta conta ativa.");
        }

        await links.Issue(db, tx, id, user.Email, "invite", clock.GetUtcNow());
        await Audit.AddAsync(db, tx, actor, "users.invite.reissued", id);
        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.NoContent();
    }

    private static async Task<IResult> SetActive(
        Guid id, SetFlag input, HttpContext http, SessionAccess access,
        NpgsqlDataSource database, TimeProvider clock)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("admin");
        var clinicId = actor.RequireClinic();
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var plan = await BillingEndpoints.RequireOperational(db, tx, clinicId, clock);
        var user = await GetUser(db, tx, clinicId, id);
        if (input.Value == user.Active)
        {
            return TypedResults.NoContent();
        }

        if (input.Value)
        {
            await CheckLogins(db, tx, clinicId, plan);
        }
        else if (user.Role == "admin")
        {
            var admins = await db.QuerySingleAsync<int>("""
                SELECT count(*)::int FROM odonto.users
                WHERE clinic_id = @clinicId AND role = 'admin' AND active AND password_hash IS NOT NULL
                """, new { clinicId }, tx);
            if (!user.PendingInvite && admins <= 1)
            {
                throw ApiException.Conflict("last_admin", "A clínica precisa de um administrador ativo.");
            }
        }

        await db.ExecuteAsync("UPDATE odonto.users SET active = @value WHERE id = @id",
            new { id, input.Value }, tx);
        if (!input.Value)
        {
            await db.ExecuteAsync("""
                DELETE FROM odonto.sessions WHERE user_id = @id;
                DELETE FROM odonto.account_links WHERE user_id = @id;
                DELETE FROM odonto.mfa_challenges WHERE user_id = @id;
                """, new { id }, tx);
        }

        await Audit.AddAsync(db, tx, actor, input.Value ? "users.activated" : "users.deactivated", id);
        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.NoContent();
    }

    private static async Task<IResult> SetNotes(
        Guid id, SetFlag input, HttpContext http, SessionAccess access,
        NpgsqlDataSource database, TimeProvider clock)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("admin");
        var clinicId = actor.RequireClinic();
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        await BillingEndpoints.RequireOperational(db, tx, clinicId, clock);
        var user = await GetUser(db, tx, clinicId, id);
        if (user.Role != "reception")
        {
            throw ApiException.Invalid("invalid_notes_role", "Esta concessão se aplica à recepção.");
        }

        await db.ExecuteAsync("UPDATE odonto.users SET notes_access = @value WHERE id = @id",
            new { id, input.Value }, tx);
        await Audit.AddAsync(db, tx, actor, input.Value ? "users.notes.granted" : "users.notes.revoked", id);
        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.NoContent();
    }

    internal static async Task CheckLogins(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinicId, Plan plan)
    {
        var count = await db.QuerySingleAsync<int>(
            "SELECT count(*)::int FROM odonto.users WHERE clinic_id = @clinicId AND active",
            new { clinicId }, tx);
        BillingRules.RequireCapacity(count, plan.Logins);
    }

    private static async Task<UserItem> GetUser(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinicId, Guid id)
    {
        return await db.QuerySingleOrDefaultAsync<UserItem>($"""
            SELECT {UserColumns} FROM odonto.users WHERE clinic_id = @clinicId AND id = @id FOR UPDATE
            """, new { clinicId, id }, tx) ?? throw ApiException.NotFound();
    }

    private sealed record ClinicItem(Guid Id, string Slug, string Name, string State, string Plan);
    private sealed record UserItem(
        Guid Id, string Email, string DisplayName, string Role, bool Active, bool NotesAccess,
        bool PendingInvite, Guid? DentistId);
}

internal sealed record ProvisionClinic(string? Slug, string? Name, string? Plan, string? AdminEmail, string? AdminName);
internal sealed record InviteUser(string? Email, string? Name, string? Role);
internal sealed record SetFlag(bool Value);
