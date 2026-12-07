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
    internal bool RegistrarEnabled => Guid.TryParseExact(config["Cloudflare:AccountId"], "N", out _) &&
        !string.IsNullOrWhiteSpace(config["Cloudflare:RegistrarToken"]);
    internal decimal RegistrarBudget => config.GetValue<decimal>("Cloudflare:MaximumRegistrationUsd");
    private string Registrar => "/client/v4/accounts/" + config["Cloudflare:AccountId"] + "/registrar";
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

    internal async Task<RegistrarOption[]> Quote(string hostname, CancellationToken token)
    {
        RequireRegistrar();
        var label = hostname.Split('.')[0];
        var options = await Call<RegistrarResult>(HttpMethod.Get,
            Registrar + "/domain-search?limit=5&q=" + Uri.EscapeDataString(label), null, token, registrar: true);
        var domains = options.Domains.Select(domain => domain.Name)
            .Where(name => Uri.CheckHostName(name) == UriHostNameType.Dns).Prepend(hostname).Distinct().Take(6).ToArray();
        return await Check(domains, token);
    }

    internal async Task<RegistrarOption[]> Check(string[] domains, CancellationToken token)
    {
        RequireRegistrar();
        var result = await Call<RegistrarResult>(HttpMethod.Post, Registrar + "/domain-check", new { domains }, token, registrar: true);
        return result.Domains.Where(domain => domains.Contains(domain.Name, StringComparer.Ordinal)).ToArray();
    }

    internal Task<RegistrarStatus> Register(string hostname, RegistrarContact contact, CancellationToken token) =>
        Call<RegistrarStatus>(HttpMethod.Post, Registrar + "/registrations", new
        {
            domain_name = hostname,
            years = 1,
            auto_renew = false,
            contacts = new
            {
                registrant = new
                {
                    contact.Email,
                    contact.Phone,
                    postal_info = new
                    {
                        contact.Name,
                        organization = contact.Organization,
                        address = new { contact.Street, contact.City, contact.State, country_code = "BR", postal_code = contact.PostalCode }
                    }
                }
            }
        }, token, registrar: true, asynchronous: true);

    internal Task<RegistrarStatus> RegistrationStatus(string hostname, CancellationToken token) =>
        Call<RegistrarStatus>(HttpMethod.Get, Registrar + "/registrations/" + Uri.EscapeDataString(hostname) + "/registration-status",
            null, token, registrar: true);

    private void RequireRegistrar()
    {
        if (!RegistrarEnabled)
        {
            throw ApiException.Conflict("registrar_unavailable", "A consulta ao registrador ainda não está habilitada neste ambiente.");
        }
    }

    private async Task<T> Call<T>(HttpMethod method, string path, object? body, CancellationToken token, bool registrar = false,
        bool asynchronous = false)
    {
        using var request = new HttpRequestMessage(method, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", config[registrar ? "Cloudflare:RegistrarToken" : "Cloudflare:ApiToken"]);
        if (asynchronous)
        {
            request.Headers.Add("Prefer", "respond-async");
        }
        if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }
        try
        {
            using var response = await client.SendAsync(request, token);
            if (asynchronous && response.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.UnprocessableEntity)
            {
                throw ApiException.Invalid("registrar_contact_rejected", "A Cloudflare recusou os dados do registro. Confira o titular e a extensão.");
            }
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
    private sealed record RegistrarResult(RegistrarOption[] Domains);
}

internal sealed record RegistrarOption(string Name, bool Registrable, string? Reason, RegistrarPrice? Pricing);
internal sealed record RegistrarPrice(string Currency,
    [property: JsonPropertyName("registration_cost"), JsonNumberHandling(JsonNumberHandling.AllowReadingFromString)] decimal RegistrationCost,
    [property: JsonPropertyName("renewal_cost"), JsonNumberHandling(JsonNumberHandling.AllowReadingFromString)] decimal RenewalCost);
internal sealed record RegistrarStatus(string State);
internal sealed record RegistrarContact(string Name, string? Organization, string Email, string Phone, string Street,
    string City, string State, string PostalCode);
