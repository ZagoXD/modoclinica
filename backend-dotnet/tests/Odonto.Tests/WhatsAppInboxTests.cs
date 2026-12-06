using Odonto.Api.Messaging;
using Xunit;

namespace Odonto.Tests;

public sealed class WhatsAppInboxTests
{
    [Fact]
    public void EmptyTextIsAbsentAndShortTextIsPreserved()
    {
        Assert.Null(WhatsAppInbox.BoundedBody(" \n"));
        Assert.Equal("Remarcar, por favor.", WhatsAppInbox.BoundedBody("Remarcar, por favor."));
    }

    [Fact]
    public void LongTextIsBoundedWithoutSplittingSurrogatePairs()
    {
        var prefix = new string('a', 1599);
        Assert.Equal(prefix, WhatsAppInbox.BoundedBody(prefix + "😀b"));
        Assert.Equal(new string('a', 1600), WhatsAppInbox.BoundedBody(prefix + "ab"));
    }
}
