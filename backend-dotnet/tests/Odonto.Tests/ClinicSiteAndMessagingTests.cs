using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Primitives;
using Odonto.Api.Clinics;
using Odonto.Api.Infrastructure;
using Odonto.Api.Messaging;
using Xunit;

namespace Odonto.Tests;

public sealed class ClinicSiteAndMessagingTests
{
    [Theory]
    [InlineData("Development", true, "provider-fixture")]
    [InlineData("Development", false, "api.cloudflare.com")]
    [InlineData("Production", true, "api.cloudflare.com")]
    public void CloudflareFixtureCannotReplaceTheProductionApi(string environment, bool enabled, string host)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration["App:UseLocalDomainFixture"] = enabled.ToString();
        Assert.Equal(host, Program.DomainCloudflareOrigin(builder.Environment, builder.Configuration).Host);
    }

    [Theory]
    [InlineData("Development", true, "provider-fixture")]
    [InlineData("Development", false, "cloudflare-dns.com")]
    [InlineData("Production", true, "cloudflare-dns.com")]
    public void DnsFixtureCannotReplaceTheProductionResolver(string environment, bool enabled, string host)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration["App:UseLocalDomainFixture"] = enabled.ToString();
        Assert.Equal(host, Program.DomainDnsOrigin(builder.Environment, builder.Configuration).Host);
    }

    [Theory]
    [InlineData("intro")]
    [InlineData("services")]
    [InlineData("address")]
    [InlineData("phone")]
    public void AClinicCanHideEachPublicSiteSection(string section)
    {
        var draft = new ClinicSiteContent("Clínica", "Atendimento", "clareza", null, null, null, [section]);
        Assert.Equal(new[] { section }, ClinicSites.Normalize(draft).HiddenSections);
    }

    [Fact]
    public void HiddenSectionsRejectUnknownDuplicateOrExcessEntries()
    {
        var draft = new ClinicSiteContent("Clínica", "Atendimento", "clareza", null, null, null);
        Assert.Null(ClinicSites.Normalize(draft with { HiddenSections = [] }).HiddenSections);
        string[][] invalid = [
            ["intro", "services", "address", "phone", "other"],
            ["phone", "phone"],
            ["other"],
        ];
        foreach (var sections in invalid)
        {
            var error = Assert.Throws<ApiException>(() => ClinicSites.Normalize(draft with { HiddenSections = sections }));
            Assert.Equal("invalid_site_sections", error.Code);
        }
    }

    [Theory]
    [InlineData(" CLINICA.example.test. ", "clinica.example.test")]
    [InlineData("clínica.example.test", "xn--clnica-4va.example.test")]
    public void CanonicalHostnamesAreStable(string value, string expected)
    {
        Assert.Equal(expected, ClinicSites.Hostname(value));
    }

    [Theory]
    [InlineData(null)]
    [InlineData(" ")]
    [InlineData("localhost")]
    [InlineData("*.example.test")]
    [InlineData("192.0.2.3")]
    [InlineData("https://example.test")]
    [InlineData("example.test/x")]
    [InlineData("example.test:80")]
    [InlineData("modoclinica.com")]
    [InlineData("dev.modoclinica.com")]
    [InlineData("sites-dev.modoclinica.com")]
    [InlineData("www.modoclinica.com")]
    public void SitesDoNotClaimReservedOrInvalidHosts(string? value)
    {
        Assert.Equal("invalid_hostname", Assert.Throws<ApiException>(() => ClinicSites.Hostname(value)).Code);
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData("  ", null)]
    [InlineData("01999", null)]
    [InlineData("+1234567890123456", null)]
    [InlineData("+01234567890", null)]
    [InlineData("0 111 222 333 444 555", null)]
    [InlineData("11 99999-2222", "+5511999992222")]
    [InlineData("(16) 3333-4444", "+551633334444")]
    [InlineData("+5516999992222", "+5516999992222")]
    public void RecipientsUseInternationalPhoneNumbers(string? raw, string? expected)
    {
        Assert.Equal(expected, WhatsAppQueue.NormalizeDestination(raw));
    }

    [Theory]
    [InlineData("https://dev.modoclinica.com", true, false)]
    [InlineData("https://modoclinica.com", false, false)]
    [InlineData("https://modoclinica.com", true, true)]
    public void LiveWhatsAppIsLimitedToTheExplicitProductionDemo(string origin, bool enabled, bool expected)
    {
        var configuration = new ConfigurationManager();
        configuration["App:PublicOrigin"] = origin;
        configuration["WhatsApp:ProductionDemoEnabled"] = enabled.ToString();
        Assert.Equal(expected, WhatsAppDispatch.LiveEnabled(configuration));
    }

    [Theory]
    [InlineData(false, true, "+12025550101", null)]
    [InlineData(true, false, "+12025550101", null)]
    [InlineData(true, true, null, null)]
    [InlineData(true, true, "", null)]
    [InlineData(true, true, "+12025550101", "+12025550101")]
    public void DemoSenderRequiresAnEnabledChannelAndAProvisionedNumber(
        bool configuredClinic, bool enabled, string? sender, string? expected)
    {
        var clinic = Guid.NewGuid();
        var configuration = new ConfigurationManager();
        configuration["App:PublicOrigin"] = "https://modoclinica.com";
        configuration["App:DemoClinicId"] = (configuredClinic ? clinic : Guid.NewGuid()).ToString();
        configuration["WhatsApp:ProductionDemoEnabled"] = enabled.ToString();
        configuration["WhatsApp:Sender"] = sender;

        if (expected is null)
        {
            Assert.Equal(404, Assert.Throws<ApiException>(() => WhatsAppEndpoints.DemoSender(clinic, configuration)).Status);
        }
        else
        {
            Assert.Equal(expected, WhatsAppEndpoints.DemoSender(clinic, configuration));
        }
    }

    [Theory]
    [InlineData(false, "demo.example.test", null)]
    [InlineData(true, null, null)]
    [InlineData(true, "", null)]
    [InlineData(true, "demo.example.test", "demo.example.test")]
    public void DemoHostnameRequiresAReservationForTheCurrentClinic(bool configuredClinic, string? hostname, string? expected)
    {
        var clinic = Guid.NewGuid();
        var configuration = new ConfigurationManager();
        configuration["App:DemoClinicId"] = (configuredClinic ? clinic : Guid.NewGuid()).ToString();
        configuration["App:DemoSiteHostname"] = hostname;

        if (expected is null)
        {
            Assert.Equal(404, Assert.Throws<ApiException>(() => ClinicSites.DemoHostname(clinic, configuration)).Status);
        }
        else
        {
            Assert.Equal(expected, ClinicSites.DemoHostname(clinic, configuration));
        }
    }

    [Theory]
    [InlineData("Development", null, null, true)]
    [InlineData("Production", "https://dev.modoclinica.com", true, true)]
    [InlineData("Production", "https://dev.modoclinica.com", false, false)]
    [InlineData("Production", "https://dev.modoclinica.com", null, false)]
    [InlineData("Production", "https://modoclinica.com", true, false)]
    [InlineData("Production", "https://clinica-piloto.modoclinica.com", true, false)]
    [InlineData("Production", "http://dev.modoclinica.com", true, false)]
    [InlineData("Production", null, true, false)]
    public void HostedMessagingSimulationRequiresExactDevOriginAndOptIn(
        string environment, string? origin, bool? enabled, bool expected)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration["App:PublicOrigin"] = origin;
        builder.Configuration["WhatsApp:HostedSimulationEnabled"] = enabled?.ToString();
        builder.Configuration["WhatsApp:ProductionDemoEnabled"] = "true";

        Assert.Equal(expected, WhatsAppDispatch.SimulationEnabled(builder.Environment, builder.Configuration));
        Assert.False(expected && WhatsAppDispatch.LiveEnabled(builder.Configuration));
    }

    [Theory]
    [InlineData("Development", null, false, false, false, "simulator")]
    [InlineData("Production", "https://dev.modoclinica.com", true, true, true, "simulator")]
    [InlineData("Production", "https://dev.modoclinica.com", false, true, true, null)]
    [InlineData("Production", "https://modoclinica.com", true, true, true, "production_demo")]
    [InlineData("Production", "https://modoclinica.com", true, true, false, null)]
    [InlineData("Production", "https://modoclinica.com", true, false, true, null)]
    public void WhatsAppChannelModeRejectsConfigurationOutsideTheAllowedEnvironment(
        string environment, string? origin, bool simulate, bool live, bool demoClinic, string? expected)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        var clinic = Guid.NewGuid();
        builder.Configuration["App:PublicOrigin"] = origin;
        builder.Configuration["App:DemoClinicId"] = (demoClinic ? clinic : Guid.NewGuid()).ToString();
        builder.Configuration["WhatsApp:HostedSimulationEnabled"] = simulate.ToString();
        builder.Configuration["WhatsApp:ProductionDemoEnabled"] = live.ToString();

        if (expected is null)
        {
            var error = Assert.Throws<ApiException>(() => WhatsAppEndpoints.ChannelMode(clinic, builder.Configuration, builder.Environment));
            Assert.Equal(404, error.Status);
        }
        else
        {
            Assert.Equal(expected, WhatsAppEndpoints.ChannelMode(clinic, builder.Configuration, builder.Environment));
        }
    }

    [Theory]
    [InlineData("Development", true, "provider-fixture")]
    [InlineData("Development", false, "api.twilio.com")]
    [InlineData("Production", true, "api.twilio.com")]
    public void TwilioFixtureCannotReplaceTheProductionOrigin(string environment, bool enabled, string host)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration["WhatsApp:UseLocalProviderFixture"] = enabled.ToString();
        Assert.Equal(host, Program.TwilioOrigin(builder.Environment, builder.Configuration).Host);
    }

    [Theory]
    [InlineData(null, false)]
    [InlineData("HX", false)]
    [InlineData("SM00000000000000000000000000000000", false)]
    [InlineData("HX0000000000000000000000000000000z", false)]
    [InlineData("HX00000000000000000000000000000001", true)]
    public void OnlyAValidContentSidCanBeDispatched(string? value, bool expected)
    {
        var configuration = new ConfigurationManager();
        configuration["WhatsApp:Templates:receipt"] = value;
        Assert.Equal(expected, WhatsAppDispatch.TryTemplate("receipt", configuration, out var sid));
        Assert.Equal(value, sid);
    }

    [Fact]
    public void CallbackSignatureUsesTheExactHttpsUrlAndSortedFormFields()
    {
        const string url = "https://modoclinica.com/api/v1/webhooks/twilio/status";
        const string token = "test-fixture-token";
        var form = new FormCollection(new Dictionary<string, StringValues>
        {
            ["To"] = "fixture-destination",
            ["MessageSid"] = "fixture-sid",
        });
        var data = Encoding.UTF8.GetBytes(url + "MessageSidfixture-sidTofixture-destination");
        var signature = Convert.ToBase64String(HMACSHA1.HashData(Encoding.UTF8.GetBytes(token), data));
        Assert.True(WhatsAppEndpoints.Authentic(url, form, signature, token));
        Assert.False(WhatsAppEndpoints.Authentic(url + "/", form, signature, token));
        Assert.False(WhatsAppEndpoints.Authentic(url, form, null, token));
        Assert.False(WhatsAppEndpoints.Authentic(url, form, signature, null));
        var duplicate = new FormCollection(new Dictionary<string, StringValues>
        {
            ["To"] = new StringValues(["first", "second"])
        });
        Assert.False(WhatsAppEndpoints.Authentic(url, duplicate, signature, token));
    }
}
