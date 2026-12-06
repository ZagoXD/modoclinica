using System.Security.Cryptography;
using Odonto.Api.Identity;
using Xunit;

namespace Odonto.Tests;

public sealed class PasswordBlocklistTests
{
    [Fact]
    public void ChecksPasswordLocallyAgainstTheVersionedList()
    {
        Assert.True(PasswordBlocklist.Contains("123456789012"));
        Assert.False(PasswordBlocklist.Contains("Passagem verde de inverno 6a52e7c0"));

        using var list = typeof(PasswordBlocklist).Assembly.GetManifestResourceStream(PasswordBlocklist.ResourceName);
        Assert.NotNull(list);
        Assert.Equal(6000 * SHA256.HashSizeInBytes, list.Length);
        Assert.Equal("8359CE2BD7753E7C52C363F4584F62EFC3D09BA60A011CE1559EBC112A9C67CC",
            Convert.ToHexString(SHA256.HashData(list)));
    }
}
