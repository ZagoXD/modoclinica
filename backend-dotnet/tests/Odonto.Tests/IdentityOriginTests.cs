using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Http;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class IdentityOriginTests
{
    [Theory]
    [InlineData("192.0.2.42", true, true, "192.0.2.42")]
    [InlineData("::ffff:192.0.2.42", true, true, "192.0.2.42")]
    [InlineData("2001:db8::42", true, true, "2001:db8::42")]
    [InlineData("192.0.2.42", false, true, "127.0.0.1")]
    [InlineData("192.0.2.42", true, false, "127.0.0.1")]
    [InlineData("invalid", true, true, "127.0.0.1")]
    [InlineData("192.0.2.42", true, null, "127.0.0.1")]
    public void UsesOnlyOriginMetadataAuthenticatedByTheProxy(
        string address, bool configured, bool? authentic, string expected)
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Loopback;
        context.Request.Headers["X-Odonto-Client-IP"] = address;
        const string key = "synthetic-test-key";
        var proof = Convert.ToHexString(HMACSHA256.HashData(Encoding.ASCII.GetBytes(key), Encoding.ASCII.GetBytes(address)));
        if (authentic is not null)
        {
            context.Request.Headers["X-Odonto-Proxy-Proof"] = authentic.Value ? proof : new string('0', 64);
        }

        var origin = new IdentityOrigin(configured ? key : null);
        Assert.Equal(IPAddress.Parse(expected), origin.Address(context));
    }
}
