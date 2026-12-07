using System.Net.Http.Json;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal sealed class DomainDns(HttpClient client)
{
    internal async Task<string[]> Lookup(string hostname, int type, string query, CancellationToken cancellation)
    {
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get,
                "/dns-query?name=" + Uri.EscapeDataString(hostname) + "&type=" + query);
            request.Headers.Accept.ParseAdd("application/dns-json");
            using var response = await client.SendAsync(request, cancellation);
            response.EnsureSuccessStatusCode();
            var dns = await response.Content.ReadFromJsonAsync<DnsResponse>(cancellation);
            return (dns is { Status: 0 } ? dns.Answer : null)?.Where(answer => answer.Type == type &&
                    answer.Name.TrimEnd('.').Equals(hostname, StringComparison.OrdinalIgnoreCase))
                .Select(answer => answer.Data).ToArray() ?? [];
        }
        catch (Exception error) when (error is HttpRequestException or System.Text.Json.JsonException ||
            (error is OperationCanceledException && !cancellation.IsCancellationRequested))
        {
            throw new ApiException(503, "dns_unavailable", "A consulta DNS está indisponível. Tente novamente.");
        }
    }

    private sealed record DnsResponse(int Status, DnsAnswer[]? Answer);
    private sealed record DnsAnswer(string Name, int Type, string Data);
}
