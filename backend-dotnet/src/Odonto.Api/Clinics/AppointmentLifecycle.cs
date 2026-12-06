using Dapper;
using Npgsql;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static partial class Appointments
{
    internal static void MapLifecycle(this RouteGroupBuilder api)
    {
        api.MapGet("/appointments/{id:guid}/history", History);
        api.MapPut("/appointments/{id:guid}", Edit);
        api.MapPost("/appointments/{id:guid}/status", ChangeState);
    }

    private static Task<IEnumerable<AppointmentHistory>> History(
        Guid id, HttpContext http, ClinicData data, int? offset) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            await Find(db, null, actor, clinic, id);
            return await db.QueryAsync<AppointmentHistory>("""
                SELECT e.id,e.actor_id AS "ActorId",u.display_name AS "ActorName",e.action,
                       e.previous_status AS "PreviousStatus",e.status,e.reason,e.prior::text AS "Prior",
                       e.updated::text AS "Updated",e.created_at AS "CreatedAt"
                FROM odonto.appointment_events e LEFT JOIN odonto.users u ON u.id=e.actor_id
                WHERE e.clinic_id=@clinic AND e.appointment_id=@id
                ORDER BY e.id LIMIT 100 OFFSET @offset
                """, new { clinic, id, offset = Math.Max(0, offset ?? 0) });
        });

    private static Task<IResult> Edit(
        Guid id, BookInput input, HttpContext http, ClinicData data, TimeProvider clock)
    {
        var context = input.Context ?? throw ApiException.Invalid("invalid_quote_context", "Informe o contexto da consulta.");
        var source = ValidateSource(input.Source);
        var note = Input.Optional(input.Notes, "observação", 2000);
        return data.Write<IResult>(http, ["admin", "reception"], async (db, tx, actor, clinic, _) =>
        {
            var old = await Find(db, tx, actor, clinic, id);
            if (!Active(old.Status))
            {
                throw ApiException.Conflict("invalid_transition", "Só é possível editar consultas ativas.");
            }

            var switched = context.PatientId != old.PatientId || context.UnitId != old.UnitId ||
                context.DentistId != old.DentistId || context.ProcedureId != old.ProcedureId || context.Mode != old.Mode;
            var moved = old.Start != input.Start.UtcDateTime;

            if (!switched && !moved)
            {
                await db.ExecuteAsync("""
                    UPDATE odonto.appointments SET notes=@note,source=@source WHERE clinic_id=@clinic AND id=@id
                    """, new { note, source, clinic, id }, tx);
                var edited = await Find(db, tx, actor, clinic, id);
                await Event(db, tx, actor, clinic, id, "edited", old.Status, edited.Status,
                    null, Snapshot(old), Snapshot(edited));
                return TypedResults.Ok(edited);
            }

            var scheduleChanged = moved || switched;
            var placement = await PriceEndpoints.CheckContext(db, tx, actor, clinic, context);
            switched |= placement.Plan?.Id != old.PlanId;
            Quote? quote = null;
            if (switched)
            {
                quote = await PriceEndpoints.Resolve(db, tx, actor, clinic, context);
                if (quote.Key != input.QuoteKey)
                {
                    return ChangedQuote(quote);
                }
            }

            var slot = await Availability.RequireSlot(db, tx, actor, clinic, context, input.Start,
                quote?.Duration ?? old.Duration, clock.GetUtcNow(), id);
            var args = new DynamicParameters(new
            {
                id,
                clinic,
                context.PatientId,
                context.DentistId,
                context.UnitId,
                context.ProcedureId,
                Mode = context.Mode,
                PlanId = quote is null ? old.PlanId : quote.PlanId,
                PlanName = quote is null ? old.PlanName : quote.PlanName,
                Duration = quote?.Duration ?? old.Duration,
                Amount = quote?.Amount ?? old.Amount,
                Currency = quote?.Currency ?? old.Currency,
                PriceSource = quote?.Source ?? old.PriceSource,
                TableId = quote is null ? old.PriceTableId : quote.TableId,
                TableName = quote is null ? old.PriceTableName : quote.TableName,
                Origin = source,
                note
            });
            args.AddDynamicParams(slot);
            await db.ExecuteAsync("""
                UPDATE odonto.appointments SET dentist_id=@DentistId,unit_id=@UnitId,patient_id=@PatientId,
                    procedure_id=@ProcedureId,plan_id=@PlanId,plan_name=@PlanName,mode=@Mode,
                    starts_at=@Start,ends_at=@End,busy_start=@BusyStart,busy_end=@BusyEnd,
                    duration=@Duration,amount=@Amount,currency=@Currency,price_source=@PriceSource,
                    price_table_id=@TableId,price_table_name=@TableName,status='scheduled',
                    source=@Origin,notes=@note
                WHERE clinic_id=@clinic AND id=@id
                """, args, tx);
            var updated = await Find(db, tx, actor, clinic, id);
            await Event(db, tx, actor, clinic, id, moved ? "rescheduled" : "edited",
                old.Status, updated.Status, null, Snapshot(old), Snapshot(updated), scheduleChanged);
            return TypedResults.Ok(updated);
        });
    }

    private static Task<IResult> ChangeState(
        Guid id, AppointmentStateInput input, HttpContext http, ClinicData data, TimeProvider clock)
    {
        var action = input.Action;
        if (action is not ("confirm" or "cancel" or "complete" or "absent" or "restore"))
        {
            throw ApiException.Invalid("invalid_transition", "Selecione uma ação válida.");
        }

        var reason = action is "cancel" or "restore"
            ? Input.Required(input.Reason, "motivo", 500) : Input.Optional(input.Reason, "motivo", 500);
        return data.Write<IResult>(http, ["admin", "reception", "dentist"], async (db, tx, actor, clinic, _) =>
        {
            if (action == "restore")
            {
                actor.RequireRole("admin");
            }
            else if (action is "confirm" or "cancel")
            {
                actor.RequireRole("admin", "reception");
            }

            var old = await Find(db, tx, actor, clinic, id);
            var status = action switch
            {
                "confirm" => "confirmed",
                "cancel" => "cancelled",
                "complete" => "completed",
                "absent" => "absent",
                _ => "scheduled"
            };
            if (old.Status == status)
            {
                return TypedResults.Ok(old);
            }

            if (action == "restore" ? Active(old.Status) : !Active(old.Status))
            {
                throw ApiException.Conflict("invalid_transition", "Esta transição não está disponível para a consulta.");
            }

            var now = clock.GetUtcNow();
            if (action is "complete" or "absent" && old.Start > now.UtcDateTime)
            {
                throw ApiException.Conflict("appointment_not_started", "A ação fica disponível no início previsto da consulta.");
            }

            if (action == "restore")
            {
                var context = new QuoteInput(old.PatientId, old.DentistId, old.UnitId, old.ProcedureId, old.Mode);
                var placement = await PriceEndpoints.CheckContext(db, tx, actor, clinic, context);
                if (placement.Plan?.Id != old.PlanId)
                {
                    throw ApiException.Conflict("plan_changed", "A modalidade original não está disponível para restaurar.");
                }

                var slot = await Availability.RequireSlot(db, tx, actor, clinic, context, old.Start,
                    old.Duration, now, id);
                await db.ExecuteAsync("""
                    UPDATE odonto.appointments SET busy_start=@BusyStart,busy_end=@BusyEnd,status=@status
                    WHERE clinic_id=@clinic AND id=@id
                    """, new { clinic, id, status, slot.BusyStart, slot.BusyEnd }, tx);
            }
            else
            {
                await db.ExecuteAsync("UPDATE odonto.appointments SET status=@status WHERE clinic_id=@clinic AND id=@id",
                    new { clinic, id, status }, tx);
            }

            await Event(db, tx, actor, clinic, id, action, old.Status, status, reason, null, null);
            return TypedResults.Ok(await Find(db, tx, actor, clinic, id));
        });
    }

    private static bool Active(string status) => status is "scheduled" or "confirmed";
}

internal sealed record AppointmentStateInput(string? Action, string? Reason);
internal sealed record AppointmentHistory(long Id, Guid? ActorId, string? ActorName, string Action,
    string? PreviousStatus, string Status, string? Reason, string? Prior, string? Updated, DateTime CreatedAt);
