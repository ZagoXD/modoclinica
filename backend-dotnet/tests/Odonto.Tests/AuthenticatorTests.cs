using System.Text;
using Odonto.Api.Identity;
using Xunit;

namespace Odonto.Tests;

public sealed class AuthenticatorTests
{
    [Fact]
    public void ImplementsKnownTotpVectorAndRejectsAlreadyUsedStep()
    {
        var key = Encoding.ASCII.GetBytes("12345678901234567890");
        var now = DateTimeOffset.FromUnixTimeSeconds(59);
        Assert.Equal("287082", Authenticator.At(key, 1));
        Assert.Equal(1L, Authenticator.Verify(key, "287082", now, null));
        Assert.Null(Authenticator.Verify(key, "287082", now, 1));
        Assert.Null(Authenticator.Verify(key, "a87082", now, null));
    }

    [Fact]
    public void PacksBase32WithoutPadding()
    {
        Assert.Equal("MZXW6", Authenticator.Base32("foo"u8));
    }
}
