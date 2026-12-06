using System.Text.Json;
using Odonto.Api.Billing;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class BillingRulesTests
{
    [Theory]
    [InlineData(-1, "active", true, false)]
    [InlineData(0, "active", true, true)]
    [InlineData(1, "grace", true, false)]
    [InlineData(2, "grace", true, false)]
    [InlineData(3, "grace", true, true)]
    [InlineData(4, "grace", true, false)]
    [InlineData(6, "grace", true, false)]
    [InlineData(7, "grace", true, true)]
    [InlineData(8, "suspended", false, false)]
    [InlineData(90, "suspended", false, false)]
    public void AppliesGraceByCalendarDay(int days, string state, bool write, bool notice)
    {
        var due = new DateOnly(2026, 12, 3);
        var result = BillingRules.State(due, due.AddDays(days));

        Assert.Equal(state, result.Code);
        Assert.Equal(Math.Max(0, days), result.DaysOverdue);
        Assert.Equal(write, result.CanOperate);
        Assert.Equal(notice, result.ShowNotice);
    }

    [Fact]
    public void SubscriptionWithoutDebtIsActiveWithoutNotice()
    {
        Assert.Equal(new BillingState("active", 0, true, false),
            BillingRules.State(null, new DateOnly(2026, 12, 3)));
    }

    [Fact]
    public void WritesExpirationOnlyForATimedDemonstration()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        var expiry = new DateTime(2026, 12, 7, 12, 0, 0, DateTimeKind.Utc);
        var normal = new BillingState("active", 0, true, false);
        var demonstration = normal with { Code = "demonstration", DemonstrationExpiresAt = expiry };

        using var regularJson = JsonDocument.Parse(JsonSerializer.Serialize(normal, options));
        using var demoJson = JsonDocument.Parse(JsonSerializer.Serialize(demonstration, options));

        Assert.False(regularJson.RootElement.TryGetProperty("demonstrationExpiresAt", out _));
        Assert.Equal(expiry, demoJson.RootElement.GetProperty("demonstrationExpiresAt").GetDateTime());
    }

    [Theory]
    [InlineData("solo", 79, 1, 1, 2)]
    [InlineData("clinic", 149, 5, 2, 8)]
    public void ResolvesTheAdvertisedPlan(string code, int monthly, int dentists, int units, int logins)
    {
        var plan = BillingRules.For(code);
        Assert.Equal((code, (decimal)monthly, dentists, units, logins),
            (plan.Code, plan.MonthlyBrl, plan.Dentists, plan.Units, plan.Logins));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Solo")]
    [InlineData("solo ")]
    [InlineData("enterprise")]
    public void RejectsUnknownPlan(string? code)
    {
        var error = Assert.Throws<ApiException>(() => BillingRules.For(code));
        Assert.Equal((400, "invalid_plan"), (error.Status, error.Code));
    }

    [Theory]
    [InlineData(0, 1)]
    [InlineData(1, 2)]
    [InlineData(4, 5)]
    [InlineData(7, 8)]
    public void AllowsActivationBelowCapacity(int count, int limit)
    {
        BillingRules.RequireCapacity(count, limit);
    }

    [Theory]
    [InlineData(1, 1)]
    [InlineData(2, 2)]
    [InlineData(5, 5)]
    [InlineData(8, 8)]
    [InlineData(9, 8)]
    public void RejectsActivationAtOrAboveCapacity(int count, int limit)
    {
        var error = Assert.Throws<ApiException>(() => BillingRules.RequireCapacity(count, limit));
        Assert.Equal((409, "plan_limit"), (error.Status, error.Code));
    }
}
