using System.Text.Json;
using Dapper;
using Npgsql;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;
using Odonto.Api.Messaging;

namespace Odonto.Api.Clinics;

internal static partial class Appointments
{
    private const string Projection = """
        a.id, a.dentist_id AS "DentistId", a.unit_id AS "UnitId", a.patient_id AS "PatientId",
        a.procedure_id AS "ProcedureId", a.starts_at AS "Start", a.ends_at AS "End",
        a.busy_start AS "BusyStart", a.busy_end AS "BusyEnd", a.duration, a.status, a.mode,
        a.plan_id AS "PlanId", a.plan_name AS "PlanName", a.amount, a.currency,
        a.price_source AS "PriceSource", a.price_table_id AS "PriceTableId", a.price_table_name AS "PriceTableName",
        a.source, a.notes, p.name AS "PatientName", d.name AS "DentistName", u.name AS "UnitName",
        r.name AS "ProcedureName"
        """;

    private const string Relations = """
        FROM odonto.appointments a
        JOIN odonto.patients p ON p.clinic_id=a.clinic_id AND p.id=a.patient_id
        JOIN odonto.dentists d ON d.clinic_id=a.clinic_id AND d.id=a.dentist_id
        JOIN odonto.units u ON u.clinic_id=a.clinic_id AND u.id=a.unit_id
        JOIN odonto.procedures r ON r.clinic_id=a.clinic_id AND r.id=a.procedure_id
        """;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    internal static void MapAppointments(this RouteGroupBuilder api)
    {
        api.MapGet("/appointments", List);
        api.MapGet("/appointments/{id:guid}", (Guid id, HttpContext http, ClinicData data) =>
            data.Read(http, (db, actor, clinic) => Find(db, null, actor, clinic, id)));
        api.MapPost("/appointments", Create)
            .Produces<Appointment>(201).ProducesProblem(409);
    }

    private static Task<IEnumerable<Appointment>> List(
        HttpContext http, ClinicData data, DateTimeOffset from, DateTimeOffset until,
        Guid? dentistId, Guid? unitId, Guid? patientId, string? status, int? offset)
    {
        if (until <= from || until - from > TimeSpan.FromDays(93))
        {
            throw ApiException.Invalid("invalid_period", "Informe um período de até 93 dias.");
        }

        return data.Read(http, async (db, actor, clinic) =>
        {
            if (dentistId is { } requestedDentist)
            {
                actor.RequireDentistScope(requestedDentist);
                await DentistEndpoints.Find(db, null, clinic, requestedDentist);
            }
            if (unitId is { } requestedUnit)
            {
                await ClinicData.RequireUnit(db, null, clinic, requestedUnit);
            }
            if (patientId is { } patient)
            {
                await PatientEndpoints.Scope(db, null, actor, clinic, patient);
            }

            var dentist = actor.Role == "dentist" ? actor.DentistId : dentistId;
            return await db.QueryAsync<Appointment>($"""
                SELECT {Projection} {Relations}
                WHERE a.clinic_id=@clinic AND a.starts_at<@until AND a.ends_at>@from
                AND (CAST(@dentist AS uuid) IS NULL OR a.dentist_id=@dentist)
                AND (CAST(@unitId AS uuid) IS NULL OR a.unit_id=@unitId)
                AND (CAST(@patientId AS uuid) IS NULL OR a.patient_id=@patientId)
                AND (CAST(@status AS text) IS NULL OR a.status=@status)
                ORDER BY a.starts_at,a.id LIMIT 100 OFFSET @offset
                """, new
            {
                clinic,
                until = until.UtcDateTime,
                from = from.UtcDateTime,
                dentist,
                unitId,
                patientId,
                status,
                offset = Math.Max(0, offset ?? 0)
            });
        });
    }

    private static Task<IResult> Create(
        BookInput input, HttpContext http, ClinicData data, TimeProvider clock)
    {
        var source = ValidateSource(input.Source);
        var notes = Input.Optional(input.Notes, "observação", 2000);
        var context = input.Context ?? throw ApiException.Invalid("invalid_quote_context", "Informe o contexto da consulta.");
        return data.Write<IResult>(http, ["admin", "reception"], async (db, tx, actor, clinic, _) =>
        {
            var quote = await PriceEndpoints.Resolve(db, tx, actor, clinic, context);
            if (quote.Key != input.QuoteKey)
            {
                return ChangedQuote(quote);
            }

            var now = clock.GetUtcNow();
            var slot = await Availability.RequireSlot(db, tx, actor, clinic, context, input.Start,
                quote.Duration, now);
            var id = Guid.NewGuid();
            var args = new DynamicParameters(new
            {
                id,
                clinic,
                context.PatientId,
                context.DentistId,
                context.UnitId,
                context.ProcedureId,
                Origin = source,
                notes
            });
            args.AddDynamicParams(slot);
            args.AddDynamicParams(quote);
            await db.ExecuteAsync("""
                INSERT INTO odonto.appointments (id,clinic_id,dentist_id,unit_id,patient_id,procedure_id,
                    plan_id,plan_name,mode,starts_at,ends_at,busy_start,busy_end,duration,amount,
                    currency,price_source,price_table_id,price_table_name,status,source,notes)
                VALUES (@id,@clinic,@DentistId,@UnitId,@PatientId,@ProcedureId,@PlanId,@PlanName,@Mode,
                        @Start,@End,@BusyStart,@BusyEnd,@Duration,@Amount,@Currency,@Source,
                        @TableId,@TableName,'scheduled',@Origin,@notes)
                """, args, tx);
            var booked = await Find(db, tx, actor, clinic, id);
            await Event(db, tx, actor, clinic, id, "created", null, "scheduled", null, null, Snapshot(booked));
            return TypedResults.Created($"/api/v1/appointments/{id}", booked);
        });
    }

    internal static async Task<Appointment> Find(
        NpgsqlConnection db, NpgsqlTransaction? tx, Actor actor, Guid clinic, Guid id)
    {
        var appointment = await db.QuerySingleOrDefaultAsync<Appointment>(
            $"SELECT {Projection} {Relations} WHERE a.clinic_id=@clinic AND a.id=@id",
            new { clinic, id }, tx) ?? throw ApiException.NotFound();
        actor.RequireDentistScope(appointment.DentistId);
        return appointment;
    }

    internal static IResult ChangedQuote(Quote quote) =>
        TypedResults.Problem(statusCode: 409, title: "A cotação mudou. Confira e confirme as novas condições.",
            extensions: new Dictionary<string, object?> { ["code"] = "quote_changed", ["quote"] = quote });

    internal static string ValidateSource(string? source) => source switch
    {
        null or "manual" => "manual",
        "phone" or "in_person" or "whatsapp" => source,
        _ => throw ApiException.Invalid("invalid_source", "Informe uma origem de agendamento válida.")
    };

    internal static object Snapshot(Appointment value) => new
    {
        value.DentistId,
        value.UnitId,
        value.PatientId,
        value.ProcedureId,
        value.Start,
        value.End,
        value.Mode,
        value.PlanId,
        value.PlanName,
        value.Amount,
        value.Currency,
        value.Duration,
        value.PriceSource,
        value.PriceTableId,
        value.PriceTableName,
        value.Source
    };

    internal static async Task Event(
        NpgsqlConnection db, NpgsqlTransaction tx, Actor actor, Guid clinic, Guid id,
        string action, string? previous, string status, string? reason, object? prior, object? updated,
        bool scheduleChanged = false)
    {
        await db.ExecuteAsync("""
            INSERT INTO odonto.appointment_events (clinic_id,appointment_id,actor_id,action,
                previous_status,status,reason,prior,updated)
            VALUES (@clinic,@id,@actorId,@action,@previous,@status,@reason,
                    CAST(@prior AS jsonb),CAST(@updated AS jsonb))
            """, new
        {
            clinic,
            id,
            actorId = actor.Id,
            action,
            previous,
            status,
            reason,
            prior = prior is null ? null : JsonSerializer.Serialize(prior, Json),
            updated = updated is null ? null : JsonSerializer.Serialize(updated, Json)
        }, tx);
        await Audit.AddAsync(db, tx, actor, $"appointment.{action}", id);
        await DashboardEndpoints.NotifyAppointment(db, tx, clinic, id, action);
        await WhatsAppQueue.RecordAppointment(db, tx, clinic, id, scheduleChanged ? "rescheduled" : action, status);
    }
}

internal sealed record BookInput(QuoteInput Context, DateTimeOffset Start, string? QuoteKey,
    string? Source, string? Notes);
internal sealed record Appointment(Guid Id, Guid DentistId, Guid UnitId, Guid PatientId, Guid ProcedureId,
    DateTime Start, DateTime End, DateTime BusyStart, DateTime BusyEnd, int Duration, string Status, string Mode,
    Guid? PlanId, string? PlanName, decimal Amount, string Currency, string PriceSource, Guid? PriceTableId,
    string? PriceTableName, string Source, string? Notes, string PatientName, string DentistName,
    string UnitName, string ProcedureName);
