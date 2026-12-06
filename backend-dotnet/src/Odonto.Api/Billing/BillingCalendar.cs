namespace Odonto.Api.Billing;

internal static class BillingCalendar
{
    internal static DateOnly LocalDate(DateTimeOffset instant) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(instant, "America/Sao_Paulo").DateTime);
}
