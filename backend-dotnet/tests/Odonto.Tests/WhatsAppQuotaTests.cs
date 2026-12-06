using Odonto.Api.Messaging;
using Xunit;

namespace Odonto.Tests;

public sealed class WhatsAppQuotaTests
{
    [Theory]
    [InlineData(0, 5, "normal")]
    [InlineData(3, 2, "normal")]
    [InlineData(4, 1, "near_limit")]
    [InlineData(5, 0, "limit")]
    public void AlertCountsHeldAndAcceptedCredits(int reserved, int available, string expected)
    {
        var cycle = new WhatsAppQuotaEndpoints.QuotaSnapshot(
            Guid.Empty, DateTime.UnixEpoch, DateTime.UnixEpoch.AddDays(1),
            5, Paused: false, Reserved: reserved, PendingReview: 0, Accepted: reserved);

        Assert.Equal(available, cycle.Available);
        Assert.Equal(expected, cycle.Alert);
    }
}
