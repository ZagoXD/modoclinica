namespace Odonto.Api.Billing;

internal static class BillingCalendar
{
    internal const string ProviderTimeZone = "America/Sao_Paulo";

    internal static DateOnly LocalDate(DateTimeOffset instant, string zone = ProviderTimeZone) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(instant, zone).DateTime);
}
