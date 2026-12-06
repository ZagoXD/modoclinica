using Microsoft.AspNetCore.Builder;
using Odonto.Api.Billing;
using Odonto.Api.Clinics;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class ClinicDomainTests
{
    private const string Clinic = "6d67d002-73da-4c9a-83b8-09d24e792ff5";
    private static readonly DateTimeOffset Now = DateTimeOffset.FromUnixTimeMilliseconds(1767225602000);

    [Theory]
    [InlineData("Production", "https://modoclinica.com", false, false, false, 30, false)]
    [InlineData("Production", "https://dev.modoclinica.com", false, false, false, 30, true)]
    [InlineData("Production", "https://dev.modoclinica.com", false, false, true, 30, false)]
    [InlineData("Production", "https://dev.modoclinica.com", false, false, false, -7, true)]
    [InlineData("Production", "https://dev.modoclinica.com", false, false, false, -8, false)]
    [InlineData("Production", "https://dev.modoclinica.com", false, false, false, null, false)]
    [InlineData("Production", "https://modoclinica.com", true, false, false, null, true)]
    [InlineData("Production", "https://modoclinica.com", true, true, false, null, false)]
    [InlineData("Development", "https://localhost", false, false, false, null, true)]
    public void SiteRightsDependOnConfirmedTestPeriodOrMatchingAssistedSite(
        string environment, string origin, bool legacy, bool released, bool demonstration, int? days, bool allowed)
    {
        const string host = "site.example.test";
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration["Billing:CheckoutMode"] = environment == "Development" ? "simulator" : "test";
        builder.Configuration["App:PublicOrigin"] = origin;
        builder.Configuration["App:AssistedSiteHosts"] = host;
        var subscription = new BillingEndpoints.Subscription("solo", null, 0, "America/Sao_Paulo", demonstration,
            null, null, null, days is { } offset
                ? BillingCalendar.LocalDate(Now).AddDays(offset).ToDateTime(TimeOnly.MinValue) : null);
        Assert.Equal(allowed, ClinicSites.CanPublish(host, Guid.Parse(Clinic), legacy, released ? Now.UtcDateTime : null,
            Now, builder.Configuration, builder.Environment, subscription));
    }

    [Theory]
    [InlineData("clinica-demo.modoclinica.com", true, true, 1, true)]
    [InlineData("clinica-demo.modoclinica.com", true, true, 0, false)]
    [InlineData("clinica-demo.modoclinica.com", true, true, null, false)]
    [InlineData("clinica-demo.modoclinica.com", true, false, 1, false)]
    [InlineData("clinica-demo.modoclinica.com", false, true, 1, false)]
    [InlineData("other.example.test", true, true, 1, false)]
    [InlineData(null, true, true, 1, false)]
    public void DemonstrationSiteRequiresTheConfiguredClinicHostAndActiveGrant(
        string? host, bool configured, bool demonstration, int? hours, bool allowed)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = "Production" });
        var clinic = Guid.Parse(Clinic);
        builder.Configuration["App:DemoClinicId"] = (configured ? clinic : Guid.Empty).ToString();
        builder.Configuration["App:DemoSiteHostname"] = "clinica-demo.modoclinica.com";
        builder.Configuration["App:PublicOrigin"] = "https://modoclinica.com";
        var subscription = new BillingEndpoints.Subscription("solo", null, 0, "America/Sao_Paulo", demonstration,
            "clinic", hours is { } offset ? Now.AddHours(offset).UtcDateTime : null, null);

        Assert.Equal(allowed, ClinicSites.CanPublish(host, clinic, false, null, Now, builder.Configuration,
            builder.Environment, subscription));
    }

    [Fact]
    public void UnboundDomainDoesNotInheritAssistedEntitlement()
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = "Development" });
        builder.Configuration["App:AssistedSiteHosts"] = "site.example.test";
        var subscription = new BillingEndpoints.Subscription("solo", null, 0, "America/Sao_Paulo", false, null, null, null);
        Assert.False(ClinicSites.CanPublish(null, Guid.Parse(Clinic), false, null,
            Now, builder.Configuration, builder.Environment, subscription));
    }

    [Theory]
    [InlineData("CORTESIA30", true, 1, true)]
    [InlineData("CORTESIA30", true, 0, false)]
    [InlineData("CORTESIA30", false, 1, false)]
    [InlineData(null, true, 1, false)]
    public void ActiveCouponAllowsAVerifiedHostOutsideTheReservedDomain(string? coupon, bool configured, int hours, bool allowed)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = "Production" });
        var clinic = Guid.Parse(Clinic);
        builder.Configuration["App:DemoClinicId"] = (configured ? clinic : Guid.Empty).ToString();
        builder.Configuration["App:DemoSiteHostname"] = "clinica-demo.modoclinica.com";
        var subscription = new BillingEndpoints.Subscription("solo", null, 0, "America/Sao_Paulo", true,
            "clinic", Now.AddHours(hours).UtcDateTime, null, CouponCode: coupon);
        Assert.Equal(allowed, ClinicSites.CanPublish("www.other.example.com", clinic, false, null, Now,
            builder.Configuration, builder.Environment, subscription));
    }

    [Theory]
    [InlineData("clinic.example.test..")]
    [InlineData("clinic..example.test")]
    [InlineData("clinic_bad.example.test")]
    [InlineData("clinic.localhost")]
    [InlineData("clinic.local")]
    public void RejectsMalformedAndLocalDnsNames(string host)
    {
        Assert.Equal("invalid_hostname", Assert.Throws<ApiException>(() => ClinicSites.Hostname(host)).Code);
    }

    [Theory]
    [InlineData("site.example.test=" + Clinic, false, true)]
    [InlineData("other.example.test=" + Clinic + ", site.example.test=" + Clinic, false, true)]
    [InlineData("site.example.test=9df2843c-96de-4abd-8acd-58f61bec7d3b", false, false)]
    [InlineData("site.example.test=" + Clinic + ",site.example.test=9df2843c-96de-4abd-8acd-58f61bec7d3b", false, false)]
    [InlineData("site.example.test,site.example.test=" + Clinic, true, false)]
    [InlineData("site.example.test=unknown", false, false)]
    [InlineData("other.example.test=" + Clinic, false, false)]
    [InlineData("site.example.test", false, false)]
    [InlineData("site.example.test", true, true)]
    [InlineData("other.example.test", true, false)]
    [InlineData(null, true, false)]
    public void MatchesAnExplicitHostnameAndTenant(string? approvals, bool development, bool expected)
    {
        Assert.Equal(expected, ClinicSites.ApprovedFor("site.example.test", Guid.Parse(Clinic), approvals, development, Now));
    }

    [Fact]
    public void PlainLocalFixturesCannotAuthorizeARealHostname()
    {
        Assert.False(ClinicSites.ApprovedFor("clinic.example.com", Guid.Parse(Clinic), "clinic.example.com", true, Now));
    }

    [Theory]
    [InlineData("site.example.test", false)]
    [InlineData("site.example.test=" + Clinic, false)]
    [InlineData("site.example.test=" + Clinic + "@invalid", false)]
    [InlineData("site.example.test=" + Clinic + "@1767225599000", false)]
    [InlineData("site.example.test=" + Clinic + "@1767225600000", false)]
    [InlineData("site.example.test=" + Clinic + "@1767225601000", true)]
    [InlineData("site.example.test=" + Clinic + "@1767225603000", false)]
    public void ReleasedHostRequiresFreshProofForItsOwner(string approval, bool expected)
    {
        var releasedAt = DateTimeOffset.FromUnixTimeMilliseconds(1767225600000).UtcDateTime;
        Assert.Equal(expected, ClinicSites.ApprovedFor("site.example.test", Guid.Parse(Clinic), approval, true, Now, releasedAt));
    }

    [Fact]
    public void AFirstBindingCanUseTimestampedProof()
    {
        const string approval = "site.example.test=" + Clinic + "@1767225601000";
        Assert.True(ClinicSites.ApprovedFor("site.example.test", Guid.Parse(Clinic), approval, false, Now));
    }

    [Theory]
    [InlineData("site.example.com", false, true)]
    [InlineData("site.example.com", true, false)]
    [InlineData("clinica-piloto.modoclinica.com", false, false)]
    [InlineData("site.example.test", false, false)]
    public void OnlyOptedInNonDemoCustomerDomainsCanBeIndexed(string hostname, bool demo, bool expected)
    {
        var approval = $"{hostname}={Clinic}";
        Assert.Equal(expected, ClinicSites.Indexable(hostname, Guid.Parse(Clinic), demo, approval, Now, null));
        Assert.False(ClinicSites.Indexable(hostname, Guid.Empty, demo, approval, Now, null));
        Assert.False(ClinicSites.Indexable(hostname, Guid.Parse(Clinic), demo, approval, Now, Now.UtcDateTime));
        Assert.False(ClinicSites.Indexable(hostname, Guid.Parse(Clinic), demo, null, Now, null));
    }

    [Theory]
    [InlineData("5511900000000")]
    [InlineData("+0511900000000")]
    [InlineData("+5511900000A00")]
    public void PublicContactRequiresAnInternationalAsciiNumber(string phone)
    {
        var draft = new ClinicSiteContent("Nome", "Sobre a clínica", "essencial", phone, null, null);
        Assert.Equal("invalid_phone", Assert.Throws<ApiException>(() => ClinicSites.Normalize(draft)).Code);
    }
}
