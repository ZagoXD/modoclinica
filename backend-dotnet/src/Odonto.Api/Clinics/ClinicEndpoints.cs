using System.Globalization;
using Dapper;
using Odonto.Api.Billing;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static class ClinicEndpoints
{
    private const string Settings = """
        SELECT id, name, address, city, uf, postal_code AS "PostalCode", phone, description,
               booking_instructions AS "BookingInstructions", cancellation_policy AS "CancellationPolicy",
               time_zone AS "TimeZone", slot_minutes AS "SlotMinutes",
               buffer_before AS "BufferBefore", buffer_after AS "BufferAfter"
        FROM odonto.clinics WHERE id = @clinic
        """;

    internal static void MapClinics(this RouteGroupBuilder api)
    {
        api.MapGet("/clinic/settings", (HttpContext http, ClinicData data) =>
            data.Read(http, (db, _, clinic) => db.QuerySingleAsync<ClinicSettingsView>(Settings, new { clinic })));
        api.MapPut("/clinic/settings", UpdateSettings);
        api.MapGet("/units", (HttpContext http, ClinicData data, int? offset) =>
            data.Read(http, (db, _, clinic) => db.QueryAsync<UnitView>("""
                SELECT id, code, name, address, city, uf, postal_code AS "PostalCode", phone, active
                FROM odonto.units WHERE clinic_id = @clinic ORDER BY name, id LIMIT 50 OFFSET @offset
                """, new { clinic, offset = Math.Max(0, offset ?? 0) })));
        api.MapPost("/units", (UnitInput input, HttpContext http, ClinicData data) =>
            SaveUnit(null, input, http, data));
        api.MapPut("/units/{id:guid}", (Guid id, UnitInput input, HttpContext http, ClinicData data) =>
            SaveUnit(id, input, http, data));
        api.MapGet("/units/{id:guid}/hours", UnitCalendar);
        api.MapPut("/units/{id:guid}/hours/{weekday:int}", SaveWeekday);
        api.MapPut("/units/{id:guid}/exceptions/{day}", SaveException);
        api.MapDelete("/units/{id:guid}/exceptions/{day}", DeleteException);
    }

    private static Task<ClinicSettingsView> UpdateSettings(ClinicSettingsInput input, HttpContext http, ClinicData data)
    {
        var values = new
        {
            name = Input.Required(input.Name, "nome", 180),
            address = Input.Optional(input.Address, "endereço", 240),
            city = Input.Optional(input.City, "cidade", 100),
            uf = input.Uf is null ? null : BrazilianUf(input.Uf),
            postalCode = Input.Optional(input.PostalCode, "CEP", 12),
            phone = Input.Optional(input.Phone, "telefone", 32),
            description = Input.Optional(input.Description, "descrição", 4000),
            booking = Input.Optional(input.BookingInstructions, "instruções", 4000),
            cancellation = Input.Optional(input.CancellationPolicy, "política", 4000),
            zone = RequireZone(input.TimeZone),
            input.SlotMinutes,
            input.BufferBefore,
            input.BufferAfter
        };
        if (values.SlotMinutes is < 5 or > 240 || values.BufferBefore is < 0 or > 240 ||
            values.BufferAfter is < 0 or > 240)
        {
            throw ApiException.Invalid("invalid_schedule_defaults", "Confira duração e margens da agenda.");
        }

        return data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var parameters = new DynamicParameters(values);
            parameters.Add("clinic", clinic);
            await db.ExecuteAsync("""
                UPDATE odonto.clinics SET name = @name, address = @address, city = @city, uf = @uf,
                    postal_code = @postalCode, phone = @phone, description = @description,
                    booking_instructions = @booking, cancellation_policy = @cancellation,
                    time_zone = @zone, slot_minutes = @SlotMinutes, buffer_before = @BufferBefore,
                    buffer_after = @BufferAfter WHERE id = @clinic
                """, parameters, tx);
            await Audit.AddAsync(db, tx, actor, "clinic.settings.updated", clinic);
            return await db.QuerySingleAsync<ClinicSettingsView>(Settings, new { clinic }, tx);
        });
    }

    private static Task<IResult> SaveUnit(Guid? id, UnitInput input, HttpContext http, ClinicData data)
    {
        var code = Input.Required(input.Code, "código", 40).ToUpperInvariant();
        var name = Input.Required(input.Name, "nome", 180);
        var address = Input.Required(input.Address, "endereço", 240);
        var city = Input.Required(input.City, "cidade", 100);
        var uf = BrazilianUf(input.Uf);
        var postalCode = Input.Optional(input.PostalCode, "CEP", 12);
        var phone = Input.Optional(input.Phone, "telefone", 32);
        return data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, plan) =>
        {
            var unitId = id ?? Guid.NewGuid();
            var active = id is { } existing ? await db.QuerySingleOrDefaultAsync<bool?>(
                "SELECT active FROM odonto.units WHERE clinic_id = @clinic AND id = @existing",
                new { clinic, existing }, tx) ?? throw ApiException.NotFound() : false;
            if (input.Active && !active)
            {
                var count = await db.QuerySingleAsync<int>(
                    "SELECT count(*)::int FROM odonto.units WHERE clinic_id = @clinic AND active", new { clinic }, tx);
                BillingRules.RequireCapacity(count, plan.Units);
            }

            const string insert = """
                INSERT INTO odonto.units (id, clinic_id, code, name, address, city, uf, postal_code, phone, active)
                VALUES (@unitId, @clinic, @code, @name, @address, @city, @uf, @postalCode, @phone, @Active)
                """;
            const string update = """
                UPDATE odonto.units SET code = @code, name = @name, address = @address, city = @city, uf = @uf,
                    postal_code = @postalCode, phone = @phone, active = @Active
                WHERE clinic_id = @clinic AND id = @unitId
                """;
            await db.ExecuteAsync(id is null ? insert : update,
                new { unitId, clinic, code, name, address, city, uf, postalCode, phone, input.Active }, tx);
            await Audit.AddAsync(db, tx, actor, id is null ? "unit.created" : "unit.updated", unitId);
            return id is null ? TypedResults.Json(new { id = unitId }, statusCode: 201) : TypedResults.NoContent();
        });
    }

    private static Task<UnitCalendarView> UnitCalendar(Guid id, HttpContext http, ClinicData data) =>
        data.Read(http, async (db, _, clinic) =>
        {
            await ClinicData.RequireUnit(db, null, clinic, id);
            var weekly = await db.QueryAsync<WeeklyHours>("""
                SELECT weekday, opens, closes FROM odonto.unit_hours
                WHERE clinic_id = @clinic AND unit_id = @id ORDER BY weekday
                """, new { clinic, id });
            var exceptions = await db.QueryAsync<DayHours>("""
                SELECT to_char(day, 'YYYY-MM-DD') AS day, opens, closes FROM odonto.unit_exceptions
                WHERE clinic_id = @clinic AND unit_id = @id ORDER BY day
                """, new { clinic, id });
            return new UnitCalendarView(weekly, exceptions);
        });

    private static Task<IResult> SaveWeekday(
        Guid id, int weekday, HoursInput input, HttpContext http, ClinicData data)
    {
        ValidateHours(input);
        if (weekday is < 1 or > 7)
        {
            throw ApiException.Invalid("invalid_weekday", "Informe dia da semana entre 1 e 7.");
        }

        return data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            await ClinicData.RequireUnit(db, tx, clinic, id);
            await db.ExecuteAsync("""
                INSERT INTO odonto.unit_hours (clinic_id, unit_id, weekday, opens, closes)
                VALUES (@clinic, @id, @weekday, @Opens, @Closes)
                ON CONFLICT (clinic_id, unit_id, weekday) DO UPDATE
                SET opens = excluded.opens, closes = excluded.closes
                """, new { clinic, id, weekday, input.Opens, input.Closes }, tx);
            await Audit.AddAsync(db, tx, actor, "unit.hours.updated", id);
            return TypedResults.NoContent();
        });
    }

    private static Task<IResult> SaveException(
        Guid id, DateOnly day, HoursInput input, HttpContext http, ClinicData data)
    {
        ValidateHours(input);
        return data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            await ClinicData.RequireUnit(db, tx, clinic, id);
            var date = day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            await db.ExecuteAsync("""
                INSERT INTO odonto.unit_exceptions (clinic_id, unit_id, day, opens, closes)
                VALUES (@clinic, @id, CAST(@date AS date), @Opens, @Closes)
                ON CONFLICT (clinic_id, unit_id, day) DO UPDATE
                SET opens = excluded.opens, closes = excluded.closes
                """, new { clinic, id, date, input.Opens, input.Closes }, tx);
            await Audit.AddAsync(db, tx, actor, "unit.exception.updated", id);
            return TypedResults.NoContent();
        });
    }

    private static Task<IResult> DeleteException(Guid id, DateOnly day, HttpContext http, ClinicData data) =>
        data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            await ClinicData.RequireUnit(db, tx, clinic, id);
            var date = day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            await db.ExecuteAsync("""
                DELETE FROM odonto.unit_exceptions WHERE clinic_id = @clinic AND unit_id = @id AND day = CAST(@date AS date)
                """, new { clinic, id, date }, tx);
            await Audit.AddAsync(db, tx, actor, "unit.exception.removed", id);
            return TypedResults.NoContent();
        });

    internal static void ValidateHours(HoursInput input)
    {
        if (input.Opens is null && input.Closes is null)
        {
            return;
        }

        if (input.Opens is null or < 0 or > 1439 || input.Closes is null or > 1440 || input.Closes <= input.Opens)
        {
            throw ApiException.Invalid("invalid_hours", "Confira os limites do horário.");
        }
    }

    internal static string BrazilianUf(string? value)
    {
        const string states = " AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO ";
        var uf = Input.Required(value, "UF", 2).ToUpperInvariant();
        return states.Contains($" {uf} ", StringComparison.Ordinal) ? uf
            : throw ApiException.Invalid("invalid_uf", "Selecione uma UF brasileira.");
    }

    private static string RequireZone(string? zone)
    {
        var id = Input.Required(zone, "fuso", 100);
        return TimeZoneInfo.TryFindSystemTimeZoneById(id, out _) ? id
            : throw ApiException.Invalid("invalid_timezone", "Selecione um fuso horário válido.");
    }
}

internal sealed record ClinicSettingsInput(string? Name, string? Address, string? City, string? Uf, string? PostalCode,
    string? Phone, string? Description, string? BookingInstructions, string? CancellationPolicy, string? TimeZone,
    int SlotMinutes, int BufferBefore, int BufferAfter);
internal sealed record ClinicSettingsView(Guid Id, string Name, string? Address, string? City, string? Uf, string? PostalCode,
    string? Phone, string? Description, string? BookingInstructions, string? CancellationPolicy, string TimeZone,
    int SlotMinutes, int BufferBefore, int BufferAfter);
internal sealed record UnitInput(string? Code, string? Name, string? Address, string? City, string? Uf,
    string? PostalCode, string? Phone, bool Active);
internal sealed record UnitView(Guid Id, string Code, string Name, string Address, string City, string Uf,
    string? PostalCode, string? Phone, bool Active);
internal sealed record HoursInput(int? Opens, int? Closes);
internal sealed record WeeklyHours(int Weekday, int? Opens, int? Closes);
internal sealed record DayHours(string Day, int? Opens, int? Closes);
internal sealed record UnitCalendarView(IEnumerable<WeeklyHours> Weekly, IEnumerable<DayHours> Exceptions);
