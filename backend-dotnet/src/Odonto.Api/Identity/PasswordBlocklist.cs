using System.Collections.Frozen;
using System.Security.Cryptography;
using System.Text;

namespace Odonto.Api.Identity;

internal static class PasswordBlocklist
{
    internal const string ResourceName = "Odonto.Api.Identity.RejectedPasswords.sha256";
    private static readonly FrozenSet<string> Fingerprints = Load();

    internal static bool Contains(string candidate) =>
        Fingerprints.Contains(Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(candidate))));

    private static FrozenSet<string> Load()
    {
        using var resource = typeof(PasswordBlocklist).Assembly.GetManifestResourceStream(ResourceName)!;
        var digests = new HashSet<string>(StringComparer.Ordinal);
        Span<byte> digest = stackalloc byte[SHA256.HashSizeInBytes];
        while (resource.Position < resource.Length)
        {
            resource.ReadExactly(digest);
            digests.Add(Convert.ToHexString(digest));
        }

        return digests.ToFrozenSet(StringComparer.Ordinal);
    }
}
