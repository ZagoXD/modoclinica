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
            UPDATE odonto.whatsapp_jobs SET state='superseded'
            WHERE clinic_id=@clinic AND appointment_id=@appointment AND state='pending'
            """, new { clinic, appointment }, tx);
        if (kind is null)
        {
            return;
        }

        await db.ExecuteAsync("""
            INSERT INTO odonto.whatsapp_jobs (clinic_id,appointment_id,kind,starts_at,run_at)
            SELECT a.clinic_id,a.id,v.kind,a.starts_at,v.run_at
            FROM odonto.appointments a JOIN odonto.whatsapp_channels w ON w.clinic_id=a.clinic_id AND w.enabled
            JOIN odonto.patients p ON p.clinic_id=a.clinic_id AND p.id=a.patient_id
            CROSS JOIN LATERAL (VALUES (@kind,now()),
                ('reminder',a.starts_at-interval '24 hours')) AS v(kind,run_at)
            WHERE a.clinic_id=@clinic AND a.id=@appointment AND p.whatsapp AND p.age_group='adult'
              AND p.state='active' AND p.phone IS NOT NULL AND a.starts_at > now()
              AND (v.kind <> 'reminder' OR (@kind <> 'cancellation' AND v.run_at > now()))
            """, new { clinic, appointment, kind }, tx);
    }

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
