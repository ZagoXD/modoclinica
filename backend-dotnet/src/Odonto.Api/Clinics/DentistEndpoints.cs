using Dapper;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static class DentistEndpoints
{
    private const string Projection = """
        id, name, cro, cro_uf AS "CroUf", email, phone, state,
        buffer_before AS "BufferBefore", buffer_after AS "BufferAfter"
        """;

    internal static void MapDentists(this RouteGroupBuilder api)
    {
        api.MapGet("/specialties", (HttpContext http, ClinicData data) => data.Read(http,
            (db, _, clinic) => db.QueryAsync<Specialty>("""
                SELECT id, name, active FROM odonto.specialties WHERE clinic_id = @clinic ORDER BY name, id
                """, new { clinic })));
        api.MapPost("/specialties", (SpecialtyInput input, HttpContext http, ClinicData data) =>
            SaveSpecialty(null, input, http, data));
        api.MapPut("/specialties/{id:guid}", (Guid id, SpecialtyInput input, HttpContext http, ClinicData data) =>
            SaveSpecialty(id, input, http, data));
        api.MapGet("/dentists", List);
        api.MapGet("/dentists/{id:guid}", Get);
        api.MapPost("/dentists", (DentistInput input, HttpContext http, ClinicData data) =>
            SaveDentist(null, input, http, data));
        api.MapPut("/dentists/{id:guid}", (Guid id, DentistInput input, HttpContext http, ClinicData data) =>
            SaveDentist(id, input, http, data));
        api.MapPut("/dentists/{id:guid}/units/{unitId:guid}", Assign);
        api.MapPut("/dentists/{id:guid}/units/{unitId:guid}/hours/{weekday:int}", Hours);
        api.MapPost("/dentists/{id:guid}/invite", Invite);
    }

    private static Task<IEnumerable<Dentist>> List(HttpContext http, ClinicData data, int? offset) =>
        data.Read(http, (db, actor, clinic) => db.QueryAsync<Dentist>($"""
            SELECT {Projection} FROM odonto.dentists WHERE clinic_id = @clinic
            AND (NOT @restricted OR id = @DentistId) ORDER BY name, id LIMIT 50 OFFSET @offset
            """, new { clinic, restricted = actor.Role == "dentist", actor.DentistId, offset = Math.Max(0, offset ?? 0) }));

    private static Task<DentistDetail> Get(Guid id, HttpContext http, ClinicData data) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            actor.RequireDentistScope(id);
            var dentist = await Find(db, null, clinic, id);
            var settings = new { clinic, id };
            var specialties = await db.QueryAsync<Guid>("""
                SELECT specialty_id FROM odonto.dentist_specialties WHERE clinic_id = @clinic AND dentist_id = @id
                """, settings);
            var units = await db.QueryAsync<Assignment>("""
                SELECT unit_id AS "UnitId", room FROM odonto.dentist_units
                WHERE clinic_id = @clinic AND dentist_id = @id
                """, settings);
            var hours = await db.QueryAsync<DentistHours>("""
                SELECT unit_id AS "UnitId", weekday, opens, closes, step FROM odonto.dentist_hours
                WHERE clinic_id = @clinic AND dentist_id = @id ORDER BY unit_id, weekday
                """, settings);
            return new DentistDetail(dentist, specialties, units, hours);
        });

    private static Task<IResult> SaveSpecialty(Guid? id, SpecialtyInput input, HttpContext http, ClinicData data)
    {
        var name = Input.Required(input.Name, "especialidade", 130);
        return data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var specialtyId = id ?? Guid.NewGuid();
            var changed = await db.ExecuteAsync(id is null
                ? "INSERT INTO odonto.specialties (id, clinic_id, name, active) VALUES (@specialtyId, @clinic, @name, @Active)"
                : "UPDATE odonto.specialties SET name = @name, active = @Active WHERE id = @specialtyId AND clinic_id = @clinic",
                new { specialtyId, clinic, name, input.Active }, tx);
            if (changed == 0)
            {
                throw ApiException.NotFound();
            }

            await Audit.AddAsync(db, tx, actor, "specialty.saved", specialtyId);
            return id is null ? TypedResults.Json(new { id = specialtyId }, statusCode: 201) : TypedResults.NoContent();
        });
    }

    private static Task<IResult> SaveDentist(Guid? id, DentistInput input, HttpContext http, ClinicData data)
    {
        var name = Input.Required(input.Name, "nome", 180);
        var cro = Input.Optional(input.Cro, "CRO", 30)?.ToUpperInvariant();
        var uf = string.IsNullOrWhiteSpace(input.CroUf) ? null : ClinicEndpoints.BrazilianUf(input.CroUf);
        var email = string.IsNullOrWhiteSpace(input.Email) ? null : Input.Email(input.Email);
        var phone = Input.Optional(input.Phone, "telefone", 32);
        var state = input.State ?? "draft";
        var specialties = (input.Specialties ?? []).Distinct().ToArray();
        if (state is not ("draft" or "active" or "inactive") ||
            cro is not null && (!cro.Any(char.IsAsciiDigit) || cro.Any(c => !(char.IsAsciiLetterOrDigit(c) || c == '-'))) ||
            input.BufferBefore is < 0 or > 240 || input.BufferAfter is < 0 or > 240)
        {
            throw ApiException.Invalid("invalid_dentist", "Confira registro, estado e margens do dentista.");
        }

        return data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, plan) =>
        {
            var dentistId = id ?? Guid.NewGuid();
            var old = id is null ? null : await Find(db, tx, clinic, dentistId);
            if (state == "active")
            {
                var hasUnit = await db.QuerySingleAsync<bool>("""
                    SELECT EXISTS(SELECT 1 FROM odonto.dentist_units d JOIN odonto.units u
                      ON u.clinic_id = d.clinic_id AND u.id = d.unit_id
                    WHERE d.clinic_id = @clinic AND d.dentist_id = @dentistId AND u.active)
                    """, new { clinic, dentistId }, tx);
                if (cro is null || uf is null || !hasUnit)
                {
                    throw ApiException.Invalid("dentist_not_ready", "Para ativar, informe CRO e vincule uma unidade ativa.");
                }

                if (old?.State != "active")
                {
                    var count = await db.QuerySingleAsync<int>(
                        "SELECT count(*)::int FROM odonto.dentists WHERE clinic_id = @clinic AND state = 'active'",
                        new { clinic }, tx);
                    BillingRules.RequireCapacity(count, plan.Dentists);
                }
            }

            var matches = await db.QuerySingleAsync<int>("""
                SELECT count(*)::int FROM odonto.specialties
                WHERE clinic_id = @clinic AND active AND id = ANY(@specialties)
                """, new { clinic, specialties }, tx);
            if (matches != specialties.Length)
            {
                throw ApiException.Invalid("invalid_specialty", "Informe especialidades ativas desta clínica.");
            }

            await db.ExecuteAsync(id is null ? """
                INSERT INTO odonto.dentists (id, clinic_id, name, cro, cro_uf, email, phone, state, buffer_before, buffer_after)
                VALUES (@dentistId, @clinic, @name, @cro, @uf, @email, @phone, @state, @BufferBefore, @BufferAfter)
                """ : """
                UPDATE odonto.dentists SET name = @name, cro = @cro, cro_uf = @uf, email = @email, phone = @phone,
                  state = @state, buffer_before = @BufferBefore, buffer_after = @BufferAfter
                WHERE id = @dentistId AND clinic_id = @clinic
                """, new { clinic, dentistId, name, cro, uf, email, phone, state, input.BufferBefore, input.BufferAfter }, tx);
            await db.ExecuteAsync("""
                DELETE FROM odonto.dentist_specialties WHERE clinic_id = @clinic AND dentist_id = @dentistId;
                INSERT INTO odonto.dentist_specialties (clinic_id, dentist_id, specialty_id)
                SELECT @clinic, @dentistId, unnest(@specialties::uuid[]);
                """, new { clinic, dentistId, specialties }, tx);
            if (old?.State == "active" && state != "active")
            {
                await db.ExecuteAsync("""
                    UPDATE odonto.users SET active = false WHERE clinic_id = @clinic AND dentist_id = @dentistId;
                    DELETE FROM odonto.sessions s USING odonto.users u
                    WHERE s.user_id = u.id AND u.clinic_id = @clinic AND u.dentist_id = @dentistId;
                    """, new { clinic, dentistId }, tx);
            }

            await Audit.AddAsync(db, tx, actor, "dentist.saved", dentistId);
            return id is null ? TypedResults.Json(new { id = dentistId }, statusCode: 201) : TypedResults.NoContent();
        });
    }

    private static Task<IResult> Assign(
        Guid id, Guid unitId, AssignmentInput input, HttpContext http, ClinicData data)
    {
        var room = Input.Optional(input.Room, "sala", 100);
        return data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            await Find(db, tx, clinic, id);
            await ClinicData.RequireUnit(db, tx, clinic, unitId, active: true);
            await db.ExecuteAsync("""
                INSERT INTO odonto.dentist_units (clinic_id, dentist_id, unit_id, room)
                VALUES (@clinic, @id, @unitId, @room)
                ON CONFLICT (clinic_id, dentist_id, unit_id) DO UPDATE SET room = excluded.room
                """, new { clinic, id, unitId, room }, tx);
            await Audit.AddAsync(db, tx, actor, "dentist.unit.saved", id);
            return TypedResults.NoContent();
        });
    }

    private static Task<IResult> Hours(
        Guid id, Guid unitId, int weekday, DentistHoursInput input, HttpContext http, ClinicData data)
    {
        ClinicEndpoints.ValidateHours(new(input.Opens, input.Closes));
        if (weekday is < 1 or > 7 || input.Step is < 5 or > 240)
        {
            throw ApiException.Invalid("invalid_hours", "Confira dia da semana e grade em minutos.");
        }

        return data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var link = await db.QuerySingleAsync<bool>("""
                SELECT EXISTS(SELECT 1 FROM odonto.dentist_units WHERE clinic_id = @clinic
                              AND dentist_id = @id AND unit_id = @unitId)
                """, new { clinic, id, unitId }, tx);
            if (!link)
            {
                throw ApiException.NotFound();
            }

            await db.ExecuteAsync("""
                INSERT INTO odonto.dentist_hours (clinic_id, dentist_id, unit_id, weekday, opens, closes, step)
                VALUES (@clinic, @id, @unitId, @weekday, @Opens, @Closes, @Step)
                ON CONFLICT (clinic_id, dentist_id, unit_id, weekday)
                  DO UPDATE SET opens = excluded.opens, closes = excluded.closes, step = excluded.step
                """, new { clinic, id, unitId, weekday, input.Opens, input.Closes, input.Step }, tx);
            await Audit.AddAsync(db, tx, actor, "dentist.hours.saved", id);
            return TypedResults.NoContent();
        });
    }

    private static Task<IResult> Invite(
        Guid id, HttpContext http, ClinicData data, AccountLinks links, TimeProvider clock) =>
        data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, plan) =>
        {
            var dentist = await Find(db, tx, clinic, id);
            if (dentist.State != "active" || dentist.Email is null)
            {
                throw ApiException.Invalid("dentist_not_ready", "Ative o dentista e informe seu e-mail.");
            }

            await AccessManagement.CheckLogins(db, tx, clinic, plan);
            var userId = Guid.NewGuid();
            var changed = await db.ExecuteAsync("""
                INSERT INTO odonto.users (id, clinic_id, dentist_id, email, display_name, role)
                VALUES (@userId, @clinic, @id, @Email, @Name, 'dentist') ON CONFLICT DO NOTHING
                """, new { userId, clinic, id, dentist.Email, dentist.Name }, tx);
            if (changed != 1)
            {
                throw ApiException.Conflict("invite_conflict", "O convite não pôde ser emitido para este dentista.");
            }

            await links.Issue(db, tx, userId, dentist.Email, "invite", clock.GetUtcNow());
            await Audit.AddAsync(db, tx, actor, "dentist.invited", userId);
            return TypedResults.Json(new { id = userId }, statusCode: 201);
        });

    internal static async Task<Dentist> Find(NpgsqlConnection db, NpgsqlTransaction? tx, Guid clinic, Guid id) =>
        await db.QuerySingleOrDefaultAsync<Dentist>(
            $"SELECT {Projection} FROM odonto.dentists WHERE clinic_id = @clinic AND id = @id",
            new { clinic, id }, tx) ?? throw ApiException.NotFound();
}

internal sealed record Specialty(Guid Id, string Name, bool Active);
internal sealed record SpecialtyInput(string? Name, bool Active);
internal sealed record Dentist(Guid Id, string Name, string? Cro, string? CroUf, string? Email, string? Phone,
    string State, int BufferBefore, int BufferAfter);
internal sealed record DentistInput(string? Name, string? Cro, string? CroUf, string? Email, string? Phone,
    string? State, int BufferBefore, int BufferAfter, Guid[]? Specialties);
internal sealed record DentistDetail(Dentist Dentist, IEnumerable<Guid> Specialties, IEnumerable<Assignment> Units,
    IEnumerable<DentistHours> Hours);
internal sealed record Assignment(Guid UnitId, string? Room);
internal sealed record AssignmentInput(string? Room);
internal sealed record DentistHours(Guid UnitId, int Weekday, int Opens, int Closes, int Step);
internal sealed record DentistHoursInput(int Opens, int Closes, int Step);
