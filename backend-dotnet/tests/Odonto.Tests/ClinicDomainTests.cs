using Odonto.Api.Clinics;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class ClinicDomainTests
{
    private const string Clinic = "6d67d002-73da-4c9a-83b8-09d24e792ff5";
    private static readonly DateTimeOffset Now = DateTimeOffset.FromUnixTimeMilliseconds(1767225602000);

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
