using Dapper;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static class DashboardEndpoints
{
    internal static void MapDashboard(this RouteGroupBuilder api)
    {
        api.MapGet("/dashboard/summary", Summary);
        api.MapGet("/notifications", ReadNotifications);
        api.MapPut("/notifications/{id:long}/read", MarkRead);
    }

    private static Task<Dashboard> Summary(HttpContext http, ClinicData data, TimeProvider clock)
    {
        return data.Read(http, async (db, actor, clinic) =>
        {
            var settings = await db.QuerySingleAsync<DashboardSource>("""
                SELECT c.name,c.time_zone AS "TimeZone",s.overdue_since::timestamp AS "OverdueSince"
                FROM odonto.clinics c JOIN odonto.subscriptions s ON s.clinic_id=c.id WHERE c.id=@clinic
                """, new { clinic });
            var date = BillingEndpoints.Today(clock, settings.TimeZone);
            var zone = TimeZoneInfo.FindSystemTimeZoneById(settings.TimeZone);
            var from = Availability.LocalToUtc(date.ToDateTime(TimeOnly.MinValue), zone);
            var until = Availability.LocalToUtc(date.AddDays(1).ToDateTime(TimeOnly.MinValue), zone);
            var dentist = actor.Role == "dentist" ? actor.DentistId : null;
            var values = new { clinic, dentist, from, until };
            var metrics = await db.QuerySingleAsync<Metrics>("""
                SELECT
                    (SELECT count(*)::int FROM odonto.patients p WHERE p.clinic_id=@clinic AND p.state='active'
                     AND (CAST(@dentist AS uuid) IS NULL OR p.dentist_id=@dentist)) AS "Patients",
                    (SELECT count(*)::int FROM odonto.dentists d WHERE d.clinic_id=@clinic AND d.state='active'
                     AND (CAST(@dentist AS uuid) IS NULL OR d.id=@dentist)) AS "Dentists",
                    (SELECT count(*)::int FROM odonto.procedures p WHERE p.clinic_id=@clinic AND p.active
                     AND (CAST(@dentist AS uuid) IS NULL OR NOT EXISTS(
                          SELECT 1 FROM odonto.procedure_dentists e WHERE e.clinic_id=@clinic AND e.procedure_id=p.id)
                          OR EXISTS(SELECT 1 FROM odonto.procedure_dentists e WHERE e.clinic_id=@clinic
                                   AND e.procedure_id=p.id AND e.dentist_id=@dentist))) AS "Procedures",
                    (SELECT count(*)::int FROM odonto.appointments a WHERE a.clinic_id=@clinic
                     AND a.starts_at>=@from AND a.starts_at<@until AND a.status<>'cancelled'
                     AND (CAST(@dentist AS uuid) IS NULL OR a.dentist_id=@dentist)) AS "Today",
                    (SELECT count(*)::int FROM odonto.appointments a WHERE a.clinic_id=@clinic
                     AND a.starts_at>=@from AND a.starts_at<@until AND a.status='scheduled'
                     AND (CAST(@dentist AS uuid) IS NULL OR a.dentist_id=@dentist)) AS "Pending"
                """, values);
            var setup = await db.QuerySingleAsync<Setup>("""
                SELECT
                    EXISTS(SELECT 1 FROM odonto.units u WHERE u.clinic_id=@clinic AND u.active) AS "Units",
                    EXISTS(SELECT 1 FROM odonto.unit_hours h JOIN odonto.units u
                      ON u.id=h.unit_id AND u.clinic_id=h.clinic_id WHERE h.clinic_id=@clinic AND h.opens IS NOT NULL
                      AND u.active) AS "UnitHours",
                    EXISTS(SELECT 1 FROM odonto.dentists d WHERE d.clinic_id=@clinic AND d.state='active'
                      AND (CAST(@dentist AS uuid) IS NULL OR d.id=@dentist)) AS "Dentists",
                    EXISTS(SELECT 1 FROM odonto.procedures p WHERE p.clinic_id=@clinic AND p.active) AS "Procedures"
                """, values);
            var schedule = await db.QueryAsync<TodayItem>("""
                SELECT a.id,a.starts_at AS "Start", a.ends_at AS "End", a.status, p.name AS "Patient",
                       d.name AS "Dentist", u.name AS "Unit"
                FROM odonto.appointments a
                JOIN odonto.patients p ON p.clinic_id=a.clinic_id AND p.id=a.patient_id
                JOIN odonto.dentists d ON d.clinic_id=a.clinic_id AND d.id=a.dentist_id
                JOIN odonto.units u ON u.clinic_id=a.clinic_id AND u.id=a.unit_id
                WHERE a.clinic_id=@clinic AND a.starts_at>=@from AND a.starts_at<@until AND a.status<>'cancelled'
                AND (CAST(@dentist AS uuid) IS NULL OR a.dentist_id=@dentist)
                ORDER BY a.starts_at,a.id LIMIT 50
                """, values);
            var due = settings.OverdueSince is { } day ? DateOnly.FromDateTime(day) : (DateOnly?)null;
            return new Dashboard(settings.Name, settings.TimeZone, BillingRules.State(due, date), metrics,
                actor.Role == "dentist" ? null : setup, schedule);
        });
    }

    private static Task<IEnumerable<Notification>> ReadNotifications(
        int? offset, HttpContext http, ClinicData data) =>
        data.Read(http, (db, actor, clinic) => db.QueryAsync<Notification>("""
            SELECT id,appointment_id AS "AppointmentId",kind,created_at AS "CreatedAt",read_at AS "ReadAt"
            FROM odonto.notifications WHERE clinic_id=@clinic AND user_id=@Id
            ORDER BY id DESC LIMIT 50 OFFSET @offset
            """, new { clinic, actor.Id, offset = Math.Max(0, offset ?? 0) }));

    private static Task<IResult> MarkRead(long id, HttpContext http, ClinicData data) =>
        data.Read<IResult>(http, async (db, actor, clinic) =>
        {
            var updated = await db.ExecuteAsync("""
                UPDATE odonto.notifications SET read_at=coalesce(read_at,now())
                WHERE id=@id AND clinic_id=@clinic AND user_id=@userId
                """, new { id, clinic, userId = actor.Id });
            return updated == 1 ? TypedResults.NoContent() : throw ApiException.NotFound();
        });

    internal static Task NotifyAppointment(
        NpgsqlConnection db, NpgsqlTransaction tx, Guid clinic, Guid appointment, string action)
    {
        return db.ExecuteAsync("""
            INSERT INTO odonto.notifications (clinic_id,user_id,appointment_id,kind)
            SELECT a.clinic_id,u.id,a.id,@action
            FROM odonto.appointments a JOIN odonto.users u ON u.clinic_id=a.clinic_id AND u.active
              AND (u.role IN ('admin','reception') OR (u.role='dentist' AND u.dentist_id=a.dentist_id))
            WHERE a.clinic_id=@clinic AND a.id=@appointment
            """, new { clinic, appointment, action }, tx);
    }

    private sealed record DashboardSource(string Name, string TimeZone, DateTime? OverdueSince);
}

internal sealed record Dashboard(string Clinic, string TimeZone, BillingState Billing, Metrics Metrics,
    Setup? Setup, IEnumerable<TodayItem> Appointments);
internal sealed record Metrics(int Patients, int Dentists, int Procedures, int Today, int Pending);
internal sealed record Setup(bool Units, bool UnitHours, bool Dentists, bool Procedures);
internal sealed record TodayItem(Guid Id, DateTime Start, DateTime End, string Status, string Patient, string Dentist, string Unit);
internal sealed record Notification(long Id, Guid? AppointmentId, string Kind, DateTime CreatedAt, DateTime? ReadAt);
