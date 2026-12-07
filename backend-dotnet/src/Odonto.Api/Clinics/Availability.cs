using System.Globalization;
using Dapper;
using Npgsql;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static class Availability
{
    internal static void MapAvailability(this RouteGroupBuilder api)
    {
        api.MapPost("/availability", (AvailabilityInput input, HttpContext http, ClinicData data, TimeProvider clock) =>
            data.Read(http, async (db, actor, clinic) =>
            {
                var context = input.Context ?? throw ApiException.Invalid("invalid_quote_context", "Informe o contexto da consulta.");
                var quote = await PriceEndpoints.Resolve(db, null, actor, clinic, context);
                var (slots, reason) = await Compute(db, null, actor, clinic, context, input.Day, quote.Duration,
                    clock.GetUtcNow());
                return new AvailabilityView(quote, slots, reason);
            }));
        api.MapGet("/schedule-blocks", BlockList);
        api.MapPost("/schedule-blocks", CreateBlock);
        api.MapDelete("/schedule-blocks/{id:guid}", RemoveBlock);
    }

    internal static async Task<Slot[]> Slots(
        NpgsqlConnection db, NpgsqlTransaction? tx, Actor actor, Guid clinic, QuoteInput context,
        DateOnly day, int duration, DateTimeOffset now, Guid? exclude = null) =>
        (await Compute(db, tx, actor, clinic, context, day, duration, now, exclude)).Slots;

    /// <summary>
    /// Horários livres do dia e, quando não há nenhum, o motivo: dentista sem expediente, unidade
    /// fechada, expedientes sem interseção ou agenda cheia.
    /// </summary>
    private static async Task<(Slot[] Slots, string? Reason)> Compute(
        NpgsqlConnection db, NpgsqlTransaction? tx, Actor actor, Guid clinic, QuoteInput context,
        DateOnly day, int duration, DateTimeOffset now, Guid? exclude = null)
    {
        var placement = await PriceEndpoints.CheckContext(db, tx, actor, clinic, context);
        var weekday = ((int)day.DayOfWeek + 6) % 7 + 1;
        var schedule = await db.QuerySingleAsync<Hours>("""
            SELECT c.time_zone AS "TimeZone",c.buffer_before AS "ClinicBefore",c.buffer_after AS "ClinicAfter",
                   CASE WHEN e.day IS NULL THEN w.opens ELSE e.opens END AS "UnitOpen",
                   CASE WHEN e.day IS NULL THEN w.closes ELSE e.closes END AS "UnitClose",
                   h.opens AS "DentistOpen",h.closes AS "DentistClose",h.step,
                   h.break_start AS "BreakStart",h.break_end AS "BreakEnd"
            FROM odonto.clinics c
            LEFT JOIN odonto.dentist_hours h ON h.clinic_id=c.id AND h.dentist_id=@DentistId
                AND h.unit_id=@UnitId AND h.weekday=@weekday
            LEFT JOIN odonto.unit_hours w ON w.clinic_id=c.id AND w.unit_id=@UnitId AND w.weekday=@weekday
            LEFT JOIN odonto.unit_exceptions e ON e.clinic_id=c.id AND e.unit_id=@UnitId AND e.day=CAST(@date AS date)
            WHERE c.id=@clinic
            """, new
        {
            clinic,
            context.DentistId,
            context.UnitId,
            weekday,
            date = day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
        }, tx);
        // Sem expediente no dia, o LEFT JOIN traz nulas juntas as colunas do dentista, que são NOT NULL.
        if (schedule.Step is not { } step)
        {
            return ([], "dentist_off");
        }

        // Abertura e fechamento são nulos juntos, pelo CHECK de unit_hours e unit_exceptions.
        if (schedule.UnitOpen is not { } unitOpen)
        {
            return ([], "unit_closed");
        }

        var unitClose = schedule.UnitClose.GetValueOrDefault();
        var dentistOpen = schedule.DentistOpen.GetValueOrDefault();
        var dentistClose = schedule.DentistClose.GetValueOrDefault();

        var dentist = placement.Dentist;
        var procedure = placement.Procedure;
        var before = Math.Max(schedule.ClinicBefore, Math.Max(dentist.BufferBefore, procedure.BufferBefore));
        var after = Math.Max(schedule.ClinicAfter, Math.Max(dentist.BufferAfter, procedure.BufferAfter));
        var zone = TimeZoneInfo.FindSystemTimeZoneById(schedule.TimeZone);
        var midnight = day.ToDateTime(TimeOnly.MinValue);
        var startOfDay = LocalToUtc(midnight, zone);
        var endOfDay = LocalToUtc(midnight.AddDays(1), zone);
        var busy = (await db.QueryAsync<Busy>("""
            SELECT busy_start AS "Start",busy_end AS "End" FROM odonto.appointments
            WHERE clinic_id=@clinic AND dentist_id=@DentistId AND status IN ('scheduled','confirmed')
                  AND busy_start < @endOfDay AND busy_end > @startOfDay
                  AND (CAST(@exclude AS uuid) IS NULL OR id<>@exclude)
            UNION ALL
            SELECT starts_at AS "Start",ends_at AS "End" FROM odonto.schedule_blocks
            WHERE clinic_id=@clinic AND dentist_id=@DentistId AND (unit_id IS NULL OR unit_id=@UnitId)
                  AND starts_at < @endOfDay AND ends_at > @startOfDay
            """, new { clinic, context.DentistId, context.UnitId, startOfDay, endOfDay, exclude }, tx)).ToList();
        // A pausa do expediente, como o almoço, ocupa a agenda como uma consulta. Início e fim vêm
        // juntos, pelo CHECK dentist_hours_break.
        if (schedule.BreakStart is { } pauseStart)
        {
            busy.Add(new Busy(LocalToUtc(midnight.AddMinutes(pauseStart), zone),
                LocalToUtc(midnight.AddMinutes(schedule.BreakEnd.GetValueOrDefault()), zone)));
        }

        var opens = Math.Max(unitOpen, dentistOpen);
        var closes = Math.Min(unitClose, dentistClose);
        if (opens >= closes)
        {
            return ([], "no_overlap");
        }

        var slots = new List<Slot>();
        for (var minute = dentistOpen; minute + duration + after <= closes; minute += step)
        {
            if (minute - before < opens)
            {
                continue;
            }

            var local = midnight.AddMinutes(minute);
            if (zone.IsInvalidTime(local) || zone.IsAmbiguousTime(local))
            {
                continue;
            }

            var start = LocalToUtc(local, zone);
            var end = start.AddMinutes(duration);
            var busyStart = start.AddMinutes(-before);
            var busyEnd = end.AddMinutes(after);
            if (start >= now.UtcDateTime && !busy.Any(item => item.Start < busyEnd && item.End > busyStart) &&
                busyEnd <= LocalToUtc(midnight.AddMinutes(closes), zone))
            {
                slots.Add(new Slot(start, end, busyStart, busyEnd));
            }
        }

        return (slots.ToArray(), slots.Count == 0 ? "full" : null);
    }

    internal static async Task<Slot> RequireSlot(
        NpgsqlConnection db, NpgsqlTransaction tx, Actor actor, Guid clinic, QuoteInput context,
        DateTimeOffset start, int duration, DateTimeOffset now, Guid? exclude = null)
    {
        var zone = await db.QuerySingleAsync<string>("SELECT time_zone FROM odonto.clinics WHERE id=@clinic",
            new { clinic }, tx);
        var localDate = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(start, TimeZoneInfo.FindSystemTimeZoneById(zone)).DateTime);
        var slots = await Slots(db, tx, actor, clinic, context, localDate, duration, now, exclude);
        return slots.SingleOrDefault(slot => slot.Start == start.UtcDateTime)
            ?? throw new ApiException(409, "slot_unavailable", "O horário não está disponível.",
                new Dictionary<string, object?> { ["alternatives"] = slots });
    }

    internal static DateTime LocalToUtc(DateTime date, TimeZoneInfo zone)
    {
        while (zone.IsInvalidTime(date))
        {
            date = date.AddMinutes(1);
        }

        return TimeZoneInfo.ConvertTimeToUtc(date, zone);
    }

    private static Task<IEnumerable<ScheduleBlock>> BlockList(
        Guid dentistId, DateTimeOffset from, DateTimeOffset until, HttpContext http, ClinicData data)
    {
        if (until <= from || until - from > TimeSpan.FromDays(93))
        {
            throw ApiException.Invalid("invalid_period", "Informe um intervalo de até 93 dias.");
        }

        return data.Read(http, async (db, actor, clinic) =>
        {
            actor.RequireDentistScope(dentistId);
            await DentistEndpoints.Find(db, null, clinic, dentistId);
            return await db.QueryAsync<ScheduleBlock>("""
                SELECT id,dentist_id AS "DentistId",unit_id AS "UnitId",starts_at AS "Start",ends_at AS "End",reason
                FROM odonto.schedule_blocks WHERE clinic_id=@clinic AND dentist_id=@dentistId
                AND starts_at<@until AND ends_at>@from ORDER BY starts_at,id
                """, new { clinic, dentistId, from = from.UtcDateTime, until = until.UtcDateTime });
        });
    }

    private static Task<IResult> CreateBlock(
        BlockInput input, HttpContext http, ClinicData data, TimeProvider clock)
    {
        var now = clock.GetUtcNow();
        if (input.Start < now || input.End <= input.Start || input.End - input.Start > TimeSpan.FromDays(366))
        {
            throw ApiException.Invalid("invalid_block", "O bloqueio deve ter um período futuro válido.");
        }

        var reason = Input.Required(input.Reason, "motivo", 300);
        return data.Write<IResult>(http, ["admin", "dentist"], async (db, tx, actor, clinic, _) =>
        {
            actor.RequireDentistScope(input.DentistId);
            await DentistEndpoints.Find(db, tx, clinic, input.DentistId);
            if (input.UnitId is { } unit && !await db.QuerySingleAsync<bool>("""
                SELECT EXISTS (SELECT 1 FROM odonto.dentist_units WHERE clinic_id=@clinic
                    AND dentist_id=@DentistId AND unit_id=@unit)
                """, new { clinic, input.DentistId, unit }, tx))
            {
                throw ApiException.NotFound();
            }

            var parameters = new
            {
                id = Guid.NewGuid(),
                clinic,
                input.DentistId,
                input.UnitId,
                start = input.Start.UtcDateTime,
                end = input.End.UtcDateTime,
                reason
            };
            var overlaps = await db.QuerySingleAsync<bool>("""
                SELECT EXISTS (SELECT 1 FROM odonto.appointments
                    WHERE clinic_id=@clinic AND dentist_id=@DentistId AND status IN ('scheduled','confirmed')
                    AND (CAST(@UnitId AS uuid) IS NULL OR unit_id=@UnitId) AND busy_start<@end AND busy_end>@start)
                """, parameters, tx);
            if (overlaps)
            {
                throw ApiException.Conflict("occupied_block", "O período possui uma consulta ativa.");
            }

            await db.ExecuteAsync("""
                INSERT INTO odonto.schedule_blocks (id,clinic_id,dentist_id,unit_id,starts_at,ends_at,reason)
                VALUES (@id,@clinic,@DentistId,@UnitId,@start,@end,@reason)
                """, parameters, tx);
            await Audit.AddAsync(db, tx, actor, "schedule.block.created", parameters.id);
            return TypedResults.Json(new { parameters.id }, statusCode: 201);
        });
    }

    private static Task<IResult> RemoveBlock(Guid id, HttpContext http, ClinicData data, TimeProvider clock) =>
        data.Write<IResult>(http, ["admin", "dentist"], async (db, tx, actor, clinic, _) =>
        {
            var block = await db.QuerySingleOrDefaultAsync<ScheduleBlock>("""
                SELECT id,dentist_id AS "DentistId",unit_id AS "UnitId",starts_at AS "Start",ends_at AS "End",reason
                FROM odonto.schedule_blocks WHERE clinic_id=@clinic AND id=@id
                """, new { clinic, id }, tx) ?? throw ApiException.NotFound();
            actor.RequireDentistScope(block.DentistId);
            if (actor.Role == "dentist" && block.Start <= clock.GetUtcNow().UtcDateTime)
            {
                throw ApiException.Forbidden();
            }

            await db.ExecuteAsync("DELETE FROM odonto.schedule_blocks WHERE clinic_id=@clinic AND id=@id",
                new { clinic, id }, tx);
            await Audit.AddAsync(db, tx, actor, "schedule.block.removed", id);
            return TypedResults.NoContent();
        });

    private sealed record Hours(string TimeZone, int ClinicBefore, int ClinicAfter, int? UnitOpen,
        int? UnitClose, int? DentistOpen, int? DentistClose, int? Step, int? BreakStart, int? BreakEnd);
    private sealed record Busy(DateTime Start, DateTime End);
}

internal sealed record AvailabilityInput(QuoteInput Context, DateOnly Day);
internal sealed record AvailabilityView(Quote Quote, Slot[] Slots, string? Reason);
internal sealed record Slot(DateTime Start, DateTime End, DateTime BusyStart, DateTime BusyEnd);
internal sealed record BlockInput(Guid DentistId, Guid? UnitId, DateTimeOffset Start, DateTimeOffset End, string? Reason);
internal sealed record ScheduleBlock(Guid Id, Guid DentistId, Guid? UnitId, DateTime Start, DateTime End, string Reason);
