using System.Net;
using System.Security.Cryptography;
using System.Text;

namespace Odonto.Api.Infrastructure;

internal sealed class IdentityOrigin(string? configuredKey)
{
    private readonly byte[]? proxyKey =
        string.IsNullOrEmpty(configuredKey) ? null : Encoding.ASCII.GetBytes(configuredKey);

    internal IPAddress? Address(HttpContext context)
    {
        var fallback = context.Connection.RemoteIpAddress;
        var address = context.Request.Headers["X-Odonto-Client-IP"].ToString();
        var proof = context.Request.Headers["X-Odonto-Proxy-Proof"].ToString();
        if (proxyKey is null || proof.Length != 64 || !IPAddress.TryParse(address, out var client))
        {
            return fallback;
        }

        var expected = Convert.ToHexString(HMACSHA256.HashData(proxyKey, Encoding.ASCII.GetBytes(address)));
        if (!CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(proof)))
        {
            return fallback;
        }

        return client.IsIPv4MappedToIPv6 ? client.MapToIPv4() : client;
    }
}
