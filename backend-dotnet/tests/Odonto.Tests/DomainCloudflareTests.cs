using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.Configuration;
using Odonto.Api.Clinics;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class DomainCloudflareTests
{
    private const string ZoneId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    private const string Account = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    private const string Domain = "customer.example.com";
    private const string Target = "sites-prod.modoclinica.com";

    [Theory]
    [InlineData("Cloudflare:ApiToken", "")]
    [InlineData("Cloudflare:SaasZoneId", "wrong")]
    [InlineData("Cloudflare:AccountId", "wrong")]
    [InlineData("Cloudflare:CnameTarget", "")]
    public void AutomationRequiresScopedConfiguration(string name, string value)
    {
        var config = Configuration();
        Assert.True(DomainCloudflare.Configured(config));
        config[name] = value;
        Assert.False(DomainCloudflare.Configured(config));
    }

    [Theory]
    [InlineData("managed.example.com", "legacy.example.com", "https://dev.modoclinica.com", "managed.example.com")]
    [InlineData(null, "legacy.example.com", "https://modoclinica.com", "legacy.example.com")]
    [InlineData(null, null, "https://modoclinica.com", Target)]
    [InlineData(null, null, "https://dev.modoclinica.com", "sites-dev.modoclinica.com")]
    [InlineData(null, null, "http://localhost:3000", null)]
    public void DomainInstructionsPreferTheConfiguredTarget(string? managed, string? legacy, string origin, string? expected)
    {
        var config = Configuration();
        config["Cloudflare:CnameTarget"] = managed;
        config["App:DomainCnameTarget"] = legacy;
        config["App:PublicOrigin"] = origin;
        Assert.Equal(expected, DomainOnboarding.CnameTarget(config));
    }

    [Fact]
    public async Task MissingParentZoneLeavesDnsExternal()
    {
        using var client = Client(_ => Envelope(Array.Empty<object>()));
        var cloudflare = new DomainCloudflare(client, Configuration());
        Assert.Null(await cloudflare.FindParent(Domain, CancellationToken.None));
    }

    [Theory]
    [InlineData("unexpected.example.com", "first.ns.cloudflare.com", "second.ns.cloudflare.com")]
    [InlineData(Domain, "first.ns.cloudflare.com", null)]
    public async Task ZoneResponseMustMatchTheRequestAndContainDelegation(
        string returned, string first, string? second)
    {
        string[] servers = second is null ? [first] : [first, second];
        using var client = Client(_ => Envelope(new[] { new { id = ZoneId, name = returned, status = "pending", name_servers = servers } }));
        var cloudflare = new DomainCloudflare(client, Configuration());
        var error = await Assert.ThrowsAsync<ApiException>(() =>
            cloudflare.EnsureZone(Domain, CancellationToken.None));
        Assert.Equal(503, error.Status);
    }

    [Theory]
    [InlineData("{\"success\":false,\"result\":[]}")]
    [InlineData("{\"success\":true,\"result\":null}")]
    [InlineData("{malformed")]
    public async Task MalformedProviderEvidenceNeverAuthorizesAnActivation(string content)
    {
        using var client = Client(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(content) });
        var cloudflare = new DomainCloudflare(client, Configuration());
        var error = await Assert.ThrowsAsync<ApiException>(() =>
            cloudflare.FindZone(Domain, CancellationToken.None));
        Assert.Equal("domain_provider_unavailable", error.Code);
    }

    [Theory]
    [InlineData("wrong.example.com", false)]
    [InlineData(Target, true)]
    public async Task CnameChecksTheTargetAndIgnoresTxtRecords(string destination, bool accepted)
    {
        using var client = Client(request =>
        {
            Assert.Equal(HttpMethod.Get, request.Method);
            return Envelope(new[] {
                new { name = Domain, type = "TXT", content = "verification" },
                new { name = Domain, type = "CNAME", content = destination }
            });
        });
        var cloudflare = new DomainCloudflare(client, Configuration());
        var zone = new DomainCloudflare.Zone(ZoneId, Domain, "active", []);
        if (accepted)
        {
            await cloudflare.EnsureCname(zone, Domain, CancellationToken.None);
        }
        else
        {
            var error = await Assert.ThrowsAsync<ApiException>(() =>
                cloudflare.EnsureCname(zone, Domain, CancellationToken.None));
            Assert.Equal("domain_dns_in_use", error.Code);
        }
    }

    [Fact]
    public async Task RegistrarRequiresItsOwnToken()
    {
        var configuration = Configuration();
        using var client = Client(_ => throw new InvalidOperationException());
        var cloudflare = new DomainCloudflare(client, configuration);
        Assert.Equal("registrar_unavailable", (await Assert.ThrowsAsync<ApiException>(() =>
            cloudflare.Quote(Domain, CancellationToken.None))).Code);
        configuration["Cloudflare:RegistrarToken"] = "synthetic-registrar";
        configuration["Cloudflare:AccountId"] = "missing";
        Assert.False(cloudflare.RegistrarEnabled);
    }

    [Theory]
    [InlineData(HttpStatusCode.BadRequest, "registrar_contact_rejected")]
    [InlineData(HttpStatusCode.UnprocessableEntity, "registrar_contact_rejected")]
    [InlineData(HttpStatusCode.ServiceUnavailable, "domain_provider_unavailable")]
    public async Task RegistrarDistinguishesContactRejectionFromUncertainRequests(HttpStatusCode status, string code)
    {
        var configuration = Configuration();
        configuration["Cloudflare:RegistrarToken"] = "synthetic-registrar";
        using var client = Client(request =>
        {
            Assert.Equal(HttpMethod.Post, request.Method);
            Assert.Equal("synthetic-registrar", request.Headers.Authorization!.Parameter);
            Assert.Contains("respond-async", request.Headers.GetValues("Prefer"));
            return new HttpResponseMessage(status);
        });
        var cloudflare = new DomainCloudflare(client, configuration);
        var contact = DomainRegistration.Contact(new("Titular", null, "qa@example.test", "+55.1630004321", "Rua Exemplo, 1", "Cidade", "sp", "14000000"));
        Assert.Equal("SP", contact.State);
        Assert.Equal(code, (await Assert.ThrowsAsync<ApiException>(() => cloudflare.Register(Domain, contact, CancellationToken.None))).Code);
    }

    [Theory]
    [InlineData("modoclinica.com")]
    [InlineData("teste.modoclinica.com")]
    public void RegistrarRejectsNamesReservedForThePlatform(string hostname) =>
        Assert.Equal("invalid_hostname", Assert.Throws<ApiException>(() => DomainRegistration.Hostname(hostname)).Code);

    [Fact]
    public void RegistrarRequiresContactAndInternationalTelephone()
    {
        Assert.Equal("missing_registrar_contact", Assert.Throws<ApiException>(() => DomainRegistration.Contact(null)).Code);
        Assert.Equal("invalid_registrar_phone", Assert.Throws<ApiException>(() =>
            DomainRegistration.Contact(new("Autor", null, "qa@example.test", "1630004321", "Rua", "Cidade", "SP", "14000000"))).Code);
    }

    [Theory]
    [InlineData(false, "USD")]
    [InlineData(true, "BRL")]
    [InlineData(true, null)]
    public void RegistrarRequiresAnAvailableDomainWithUsdPrice(bool available, string? currency)
    {
        var option = new RegistrarOption(Domain, available, null, currency is null ? null : new(currency, 10m, 12m));
        Assert.Equal("registrar_domain_unavailable", Assert.Throws<ApiException>(() =>
            DomainRegistration.ConfirmPrice(option, 10m, 12m, 20m)).Code);
        Assert.Equal("registrar_domain_unavailable", Assert.Throws<ApiException>(() =>
            DomainRegistration.ConfirmPrice(null, 10m, 12m, 20m)).Code);
    }

    [Theory]
    [InlineData(0, 12, 20)]
    [InlineData(10, 0, 20)]
    [InlineData(10, 100000000, 20)]
    [InlineData(10.001, 12, 20)]
    [InlineData(10, 12.001, 20)]
    [InlineData(10, 12, 9)]
    public void RegistrarRejectsAnUnsupportedAmountOrExcessiveCost(decimal registration, decimal renewal, decimal limit)
    {
        var option = new RegistrarOption(Domain, true, null, new("USD", registration, renewal));
        Assert.Equal("registrar_price_changed", Assert.Throws<ApiException>(() =>
            DomainRegistration.ConfirmPrice(option, registration, renewal, limit)).Code);
    }

    private static IConfigurationRoot Configuration() => new ConfigurationBuilder().AddInMemoryCollection(
        new Dictionary<string, string?>
        {
            ["Cloudflare:ApiToken"] = "synthetic-cloudflare-token",
            ["Cloudflare:SaasZoneId"] = ZoneId,
            ["Cloudflare:AccountId"] = Account,
            ["Cloudflare:CnameTarget"] = Target,
        }).Build();

    private static HttpResponseMessage Envelope(object result) =>
        new(HttpStatusCode.OK) { Content = JsonContent.Create(new { success = true, result }) };

    private static HttpClient Client(Func<HttpRequestMessage, HttpResponseMessage> send) =>
        new(new Handler(send)) { BaseAddress = new Uri("https://api.cloudflare.com") };

    private sealed class Handler(Func<HttpRequestMessage, HttpResponseMessage> send) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(send(request));
    }
}
