namespace Odonto.Api.Messaging;

internal static class WhatsAppSchedule
{
    private const int OpeningHour = 8;
    private const int ClosingHour = 20;

    internal static DateTimeOffset? NextDelivery(
        DateTimeOffset notBefore, DateTimeOffset appointment, string kind, TimeZoneInfo zone)
    {
        var local = TimeZoneInfo.ConvertTime(notBefore, zone).DateTime;
        var earliest = InsideWindow(local) ? notBefore : OpeningAfter(local, zone);
        var expires = kind == "reminder" ? earliest > appointment.AddHours(-2) : earliest >= appointment;
        return expires ? null : earliest;
    }

    internal static DateTimeOffset? Reminder(
        DateTimeOffset now, DateTimeOffset appointment, TimeZoneInfo zone)
    {
        var nominal = appointment.AddHours(-24);
        var local = TimeZoneInfo.ConvertTime(nominal, zone).DateTime;
        if (InsideWindow(local))
        {
            return nominal > now ? nominal : null;
        }

        var windowDate = local.Hour < OpeningHour ? local.Date.AddDays(-1) : local.Date;
        var latest = WindowBoundary(windowDate.AddHours(ClosingHour).AddMinutes(-1), zone, -1);
        return latest > now ? latest : null;
    }

    private static bool InsideWindow(DateTime local) => local.Hour is >= OpeningHour and < ClosingHour;

    private static DateTimeOffset OpeningAfter(DateTime local, TimeZoneInfo zone)
    {
        var windowDate = local.Hour < OpeningHour ? local.Date : local.Date.AddDays(1);
        return WindowBoundary(windowDate.AddHours(OpeningHour), zone, 1);
    }

    private static DateTimeOffset WindowBoundary(DateTime local, TimeZoneInfo zone, int direction)
    {
        while (zone.IsInvalidTime(local))
        {
            local = local.AddMinutes(direction);
        }
        return TimeZoneInfo.ConvertTimeToUtc(local, zone);
    }
}
