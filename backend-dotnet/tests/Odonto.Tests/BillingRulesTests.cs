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
    [InlineData(3, "grace", true, true)]
    [InlineData(7, "grace", true, true)]
    [InlineData(8, "suspended", false, false)]
    public void AppliesGraceByCalendarDay(int days, string state, bool write, bool notice)
    {
        var due = new DateOnly(2026, 12, 3);
        var result = BillingRules.State(due, due.AddDays(days));

        Assert.Equal(state, result.Code);
        Assert.Equal(write, result.CanOperate);
        Assert.Equal(notice, result.ShowNotice);
    }

    [Fact]
    public void RejectsActivationAtThePlanLimit()
    {
        BillingRules.RequireCapacity(1, BillingRules.Solo.Logins);
        Assert.Equal(409, Assert.Throws<ApiException>(() =>
            BillingRules.RequireCapacity(2, BillingRules.Solo.Logins)).Status);
    }
}
