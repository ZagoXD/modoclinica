using Dapper;
using Npgsql;

namespace Odonto.Api.Messaging;

internal static class WhatsAppQueue
{
    internal static async Task RecordAppointment(
        NpgsqlConnection db, NpgsqlTransaction tx, Guid clinic, Guid appointment, string action, string status)
    {
        var kind = action switch
        {
            "created" => "receipt",
            "rescheduled" => "reschedule",
            "cancelled" or "cancel" => "cancellation",
            _ => null
        };
        if (kind is null && status is "scheduled" or "confirmed")
        {
            return;
        }

        await db.ExecuteAsync("""
            UPDATE odonto.whatsapp_jobs
            SET state=CASE WHEN state='pending' THEN 'superseded' ELSE state END,
                invalidated_at=transaction_timestamp()
            WHERE clinic_id=@clinic AND appointment_id=@appointment AND invalidated_at IS NULL
            """, new { clinic, appointment }, tx);
        if (kind is null)
        {
            return;
        }

        var schedule = await db.QuerySingleOrDefaultAsync<AppointmentSchedule>("""
            SELECT a.starts_at AS "StartsAt", c.time_zone AS "TimeZone",
                   transaction_timestamp() AS "Now", p.phone,
                   NOT (@kind=ANY(c.whatsapp_disabled_kinds)) AS "PrimaryEnabled",
                   NOT ('reminder'=ANY(c.whatsapp_disabled_kinds)) AS "ReminderEnabled"
            FROM odonto.appointments a JOIN odonto.whatsapp_channels w ON w.clinic_id=a.clinic_id AND w.enabled
            JOIN odonto.clinics c ON c.id=a.clinic_id
            JOIN odonto.patients p ON p.clinic_id=a.clinic_id AND p.id=a.patient_id
            WHERE a.clinic_id=@clinic AND a.id=@appointment AND p.whatsapp AND p.age_group='adult'
              AND p.state='active' AND p.phone IS NOT NULL AND a.starts_at > transaction_timestamp()
            """, new { clinic, appointment, kind }, tx);
        if (schedule is null || NormalizeDestination(schedule.Phone) is null)
        {
            return;
        }

        var zone = TimeZoneInfo.FindSystemTimeZoneById(schedule.TimeZone);
        var jobs = new[]
        {
            new { clinic, appointment, kind, schedule.StartsAt,
                runAt = schedule.PrimaryEnabled ? WhatsAppSchedule.NextDelivery(schedule.Now, schedule.StartsAt, kind, zone) : null },
            new { clinic, appointment, kind = "reminder", schedule.StartsAt,
                runAt = schedule.ReminderEnabled && kind != "cancellation" ? WhatsAppSchedule.Reminder(schedule.Now, schedule.StartsAt, zone) : null }
        };
        await db.ExecuteAsync("""
            INSERT INTO odonto.whatsapp_jobs (clinic_id,appointment_id,kind,starts_at,run_at)
            VALUES (@clinic,@appointment,@kind,@StartsAt,@runAt)
            """, jobs.Where(job => job.runAt.HasValue), tx);
    }

    private sealed record AppointmentSchedule(DateTime StartsAt, string TimeZone, DateTime Now, string Phone, bool PrimaryEnabled, bool ReminderEnabled);

    internal static string? NormalizeDestination(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }
        var digits = new string(value.Where(char.IsAsciiDigit).ToArray());
        if (!value.StartsWith('+') && digits.Length is 10 or 11)
        {
            digits = "55" + digits;
        }
        return digits.Length is >= 8 and <= 15 && digits[0] != '0' ? "+" + digits : null;
    }
}
