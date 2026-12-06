using System.Globalization;
using Odonto.Api.Messaging;
using Xunit;

namespace Odonto.Tests;

public sealed class WhatsAppScheduleTests
{
    private static readonly TimeZoneInfo Clinic = TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo");

    [Theory]
    [InlineData("2026-12-06T10:59:00Z", "2026-12-07T12:00:00Z", "receipt", "2026-12-06T11:00:00Z")]
    [InlineData("2026-12-06T22:59:00Z", "2026-12-07T12:00:00Z", "receipt", "2026-12-06T22:59:00Z")]
    [InlineData("2026-12-06T23:00:00Z", "2026-12-07T14:00:00Z", "cancellation", "2026-12-07T11:00:00Z")]
    [InlineData("2026-12-06T23:00:00Z", "2026-12-07T11:00:00Z", "receipt", null)]
    [InlineData("2026-12-06T12:00:00Z", "2026-12-06T13:00:00Z", "receipt", "2026-12-06T12:00:00Z")]
    [InlineData("2026-12-06T12:00:00Z", "2026-12-06T13:59:00Z", "reminder", null)]
    [InlineData("2026-12-06T12:00:00Z", "2026-12-06T14:00:00Z", "reminder", "2026-12-06T12:00:00Z")]
    [InlineData("2026-12-06T12:00:00Z", "2026-12-06T14:01:00Z", "reminder", "2026-12-06T12:00:00Z")]
    public void RevalidatesLocalWindowAndExpiry(
        string now, string appointment, string kind, string? expected)
    {
        Assert.Equal(expected is null ? null : Timestamp(expected),
            WhatsAppSchedule.NextDelivery(Timestamp(now), Timestamp(appointment), kind, Clinic));
    }

    [Theory]
    [InlineData("2026-12-04T12:00:00Z", "2026-12-06T12:00:00Z", "2026-12-05T12:00:00Z")]
    [InlineData("2026-12-04T12:00:00Z", "2026-12-06T10:59:00Z", "2026-12-04T22:59:00Z")]
    [InlineData("2026-12-05T12:00:00Z", "2026-12-06T23:00:00Z", "2026-12-05T22:59:00Z")]
    [InlineData("2026-12-05T22:59:00Z", "2026-12-06T23:00:00Z", null)]
    [InlineData("2026-12-05T13:00:00Z", "2026-12-06T12:00:00Z", null)]
    public void MovesReminderEarlierAndSuppressesMissedWindows(string now, string appointment, string? expected)
    {
        Assert.Equal(expected is null ? null : Timestamp(expected),
            WhatsAppSchedule.Reminder(Timestamp(now), Timestamp(appointment), Clinic));
    }

    [Fact]
    public void OpeningMovesToTheFirstValidMinuteAcrossATimeZoneGap()
    {
        var start = TimeZoneInfo.TransitionTime.CreateFixedDateRule(new DateTime(1, 1, 1, 8, 0, 0), 3, 8);
        var end = TimeZoneInfo.TransitionTime.CreateFixedDateRule(new DateTime(1, 1, 1, 8, 0, 0), 10, 1);
        var rule = TimeZoneInfo.AdjustmentRule.CreateAdjustmentRule(
            new DateTime(2026, 1, 1), new DateTime(2026, 12, 31), TimeSpan.FromHours(1), start, end);
        var zone = TimeZoneInfo.CreateCustomTimeZone("clinic.fixture", TimeSpan.FromHours(-3),
            "Fixture", "Standard", "Daylight", [rule]);

        Assert.Equal(Timestamp("2026-03-08T11:00:00Z"), WhatsAppSchedule.NextDelivery(
            Timestamp("2026-03-08T10:30:00Z"), Timestamp("2026-03-09T14:00:00Z"), "receipt", zone));
    }

    private static DateTimeOffset Timestamp(string value) =>
        DateTimeOffset.Parse(value, CultureInfo.InvariantCulture);
}
