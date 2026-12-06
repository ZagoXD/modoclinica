using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal sealed class DomainCloudflare(HttpClient client, IConfiguration config)
{
    private const int FreeHostnames = 95;
    internal bool Enabled => Configured(config);

    internal static bool Configured(IConfiguration config) => !string.IsNullOrWhiteSpace(config["Cloudflare:ApiToken"]) &&
        Guid.TryParseExact(config["Cloudflare:SaasZoneId"], "N", out _) &&
        Guid.TryParseExact(config["Cloudflare:AccountId"], "N", out _) &&
        !string.IsNullOrWhiteSpace(config["Cloudflare:CnameTarget"]);
    internal string Target => config["Cloudflare:CnameTarget"]!;
    private string Hosts => "/client/v4/zones/" + config["Cloudflare:SaasZoneId"] + "/custom_hostnames";

    internal async Task<Zone?> FindZone(string name, CancellationToken token)
    {
        var query = "/client/v4/zones?name=" + Uri.EscapeDataString(name) + "&account.id=" + config["Cloudflare:AccountId"];
        var zones = await Call<Zone[]>(HttpMethod.Get, query, null, token);
        return zones.SingleOrDefault(zone => zone.Name == name);
    }

    internal async Task<Zone?> FindParent(string hostname, CancellationToken token)
    {
        // A hostname can be a zone apex. Cloudflare identifies DNS zones in our account.
        var name = hostname;
        for (var level = 0; level < 8 && name.Contains('.'); level++)
        {
            if (await FindZone(name, token) is { } zone)
            {
                return zone;
            }
            name = name[(name.IndexOf('.') + 1)..];
        }
        return null;
    }

    internal async Task<Zone> EnsureZone(string domain, CancellationToken token)
    {
        var zone = await FindZone(domain, token) ??
            await Call<Zone>(HttpMethod.Post, "/client/v4/zones", new
            {
                name = domain,
                type = "full",
                account = new { id = config["Cloudflare:AccountId"] },
                jump_start = false
            }, token);
        if (zone.Name != domain || zone.NameServers.Length < 2)
        {
            throw Unavailable();
        }
        return zone;
    }

    internal async Task<EdgeHost?> FindEdge(string hostname, CancellationToken token)
    {
        var matches = await Call<EdgeHost[]>(HttpMethod.Get, Hosts + "?hostname=" + Uri.EscapeDataString(hostname), null, token);
        return matches.SingleOrDefault(host => host.Hostname == hostname);
    }

    internal async Task<EdgeHost> CreateEdge(string hostname, CancellationToken token)
    {
        var quota = await Call<Quota>(HttpMethod.Get, Hosts + "/quota", null, token);
        if (quota.Used is null or >= FreeHostnames)
        {
            throw ApiException.Conflict("domain_limit_reached", "O limite gratuito de domínios foi atingido.");
        }
        return await Call<EdgeHost>(HttpMethod.Post, Hosts, new
        {
            hostname,
            custom_origin_server = Target,
            ssl = new { method = "http", type = "dv", settings = new { min_tls_version = "1.2" } }
        }, token);
    }

    internal async Task EnsureCname(Zone zone, string hostname, CancellationToken token)
    {
        var path = "/client/v4/zones/" + zone.Id + "/dns_records";
        var records = await Call<DnsRecord[]>(HttpMethod.Get, path + "?name=" + Uri.EscapeDataString(hostname), null, token);
        var routing = records.Where(record => record.Name == hostname && record.Type is "A" or "AAAA" or "CNAME").ToArray();
        if (routing.Length == 0)
        {
            await Call<DnsRecord>(HttpMethod.Post, path, new
            {
                name = hostname,
                type = "CNAME",
                content = Target,
                ttl = 300,
                proxied = false
            }, token);
            return;
        }

        if (routing.Length != 1 || routing[0].Type != "CNAME" ||
            !routing[0].Content.TrimEnd('.').Equals(Target, StringComparison.OrdinalIgnoreCase))
        {
            throw ApiException.Conflict("domain_dns_in_use", "O endereço tem um apontamento ativo. Escolha um subdomínio livre.");
        }
    }

    private async Task<T> Call<T>(HttpMethod method, string path, object? body, CancellationToken token)
    {
        using var request = new HttpRequestMessage(method, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", config["Cloudflare:ApiToken"]);
        if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }
        try
        {
            using var response = await client.SendAsync(request, token);
            if (!response.IsSuccessStatusCode)
            {
                throw Unavailable();
            }
            var envelope = await response.Content.ReadFromJsonAsync<Response<T>>(token);
            return envelope is { Success: true, Result: not null } ? envelope.Result : throw Unavailable();
        }
        catch (Exception error) when (error is HttpRequestException or JsonException ||
            (error is OperationCanceledException && !token.IsCancellationRequested))
        {
            throw Unavailable();
        }
    }

    private static ApiException Unavailable() => new((int)HttpStatusCode.ServiceUnavailable, "domain_provider_unavailable",
        "A Cloudflare está indisponível. Tente verificar novamente.");

    private sealed record Response<T>(bool Success, T? Result);
    private sealed record Quota(int? Used);
    private sealed record DnsRecord(string Type, string Name, string Content);
    internal sealed record Zone(string Id, string Name, string Status,
        [property: JsonPropertyName("name_servers")] string[] NameServers);
    internal sealed record EdgeHost(string Id, string Hostname, string Status,
        [property: JsonPropertyName("custom_origin_server")] string? Origin, EdgeSsl Ssl);
    internal sealed record EdgeSsl(string Status);
}
