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

    [Theory]
    [InlineData(0, null, null)]
    [InlineData(29, null, null)]
    [InlineData(30, null, 1L)]
    [InlineData(60, null, null)]
    [InlineData(89, 0L, null)]
    [InlineData(59, 1L, null)]
    [InlineData(60, 2L, null)]
    [InlineData(90, null, null)]
    public void AcceptsOnlyTheCurrentThirtySecondStepAndNeverReusesIt(long seconds, long? last, long? expected)
    {
        var key = Encoding.ASCII.GetBytes("12345678901234567890");
        Assert.Equal(expected, Authenticator.Verify(key, "287082", DateTimeOffset.FromUnixTimeSeconds(seconds), last));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("87082")]
    [InlineData("0287082")]
    [InlineData("２87082")]
    public void RejectsValuesOutsideSixAsciiDigits(string? code)
    {
        var key = Encoding.ASCII.GetBytes("12345678901234567890");
        Assert.Null(Authenticator.Verify(key, code, DateTimeOffset.FromUnixTimeSeconds(59), null));
    }

    [Theory]
    [InlineData("", "")]
    [InlineData("f", "MY")]
    [InlineData("fo", "MZXQ")]
    [InlineData("foo", "MZXW6")]
    [InlineData("fooba", "MZXW6YTB")]
    public void PacksBase32WithoutPadding(string value, string expected)
    {
        Assert.Equal(expected, Authenticator.Base32(Encoding.ASCII.GetBytes(value)));
    }
}
