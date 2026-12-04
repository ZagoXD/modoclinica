using Odonto.Api.Clinics;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class ScheduleRulesTests
{
    [Theory]
    [InlineData(null, "manual")]
    [InlineData("manual", "manual")]
    [InlineData("phone", "phone")]
    [InlineData("in_person", "in_person")]
    [InlineData("whatsapp", "whatsapp")]
    public void NormalizesOrPreservesSupportedBookingSource(string? source, string expected)
    {
        Assert.Equal(expected, Appointments.ValidateSource(source));
    }

    [Theory]
    [InlineData("")]
    [InlineData("Phone")]
    [InlineData("online")]
    public void RejectsUnsupportedBookingSource(string source)
    {
        Assert.Equal("invalid_source", Assert.Throws<ApiException>(() =>
            Appointments.ValidateSource(source)).Code);
    }

    [Theory]
    [InlineData(1, 59, 6, 59)]
    [InlineData(2, 0, 7, 0)]
    [InlineData(2, 59, 7, 0)]
    [InlineData(3, 1, 7, 1)]
    public void ResolvesCalendarBoundariesAcrossTheSpringForwardGap(
        int localHour, int localMinute, int utcHour, int utcMinute)
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById("America/New_York");
        var input = new DateTime(2026, 3, 8, localHour, localMinute, 0);
        var expected = new DateTime(2026, 3, 8, utcHour, utcMinute, 0, DateTimeKind.Utc);

        var result = Availability.LocalToUtc(input, zone);

        Assert.Equal(expected, result);
        Assert.Equal(DateTimeKind.Utc, result.Kind);
    }
}
