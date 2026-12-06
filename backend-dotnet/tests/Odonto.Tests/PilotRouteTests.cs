using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Identity;
using Xunit;

namespace Odonto.Tests;

public sealed class PilotRouteTests
{
    [Theory]
    [InlineData("Development", "odonto_session", false, "local")]
    [InlineData("Production", "__Host-odonto_session", true, "public")]
    [InlineData("Staging", "__Host-odonto_session", true, "public")]
    public void SessionCookieUsesTheHostPrefixAndRejectsLegacyCookiesOutsideDevelopment(
        string environment, string name, bool secure, string expectedToken)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        var http = new DefaultHttpContext();
        http.Request.Headers.Cookie = "odonto_session=local; __Host-odonto_session=public";

        Assert.Equal(name, SessionAccess.CookieName(builder.Environment));
        Assert.Equal(expectedToken, SessionAccess.RequestToken(http, builder.Environment));
        var options = IdentityEndpoints.SessionCookie(builder.Environment);
        Assert.Equal(secure, options.Secure);
        Assert.True(options.HttpOnly);
        Assert.Equal(SameSiteMode.Strict, options.SameSite);
        Assert.Equal("/", options.Path);
        Assert.Null(options.Domain);
    }

    [Theory]
    [InlineData("Development", 20)]
    [InlineData("Production", 12)]
    [InlineData("Staging", 12)]
    public void IdentityRateLimitKeepsTheProductionLimitOutsideDevelopment(string environment, int expected)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        Assert.Equal(expected, Program.IdentityPermitLimit(builder.Environment));
    }

    [Theory]
    [InlineData("Development", false, true)]
    [InlineData("Production", false, false)]
    [InlineData("Production", true, true)]
    public void ClinicProvisioningRequiresExplicitEnablementInProduction(string environment, bool enabled, bool expected)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration["App:ClinicProvisioning"] = enabled.ToString();
        Assert.Equal(expected, Program.ClinicProvisioningEnabled(builder.Environment, builder.Configuration));
    }

    [Theory]
    [InlineData("Development", false, false)]
    [InlineData("Development", true, true)]
    [InlineData("Production", false, false)]
    public void SyntheticFixturesMustBeEnabledInDevelopment(string environment, bool enabled, bool expected)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration["Database:SeedDemo"] = enabled.ToString();

        Assert.Equal(expected, Program.SeedDemoEnabled(builder.Environment, builder.Configuration));
    }

    [Theory]
    [InlineData("Staging")]
    [InlineData("Production")]
    public void SyntheticFixturesAreRejectedInDeployedEnvironments(string environment)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration["Database:SeedDemo"] = "true";

        Assert.Throws<InvalidOperationException>(() =>
            Program.SeedDemoEnabled(builder.Environment, builder.Configuration));
    }

    [Theory]
    [InlineData("Development", false, true)]
    [InlineData("Staging", false, false)]
    [InlineData("Production", false, false)]
    [InlineData("Production", true, true)]
    public void DeployedDemonstrationsRequireAnExplicitClinic(string environment, bool configured, bool expected)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        if (configured)
        {
            builder.Configuration["App:DemoClinicId"] = Guid.NewGuid().ToString();
        }

        Assert.Equal(expected, Program.DemonstrationRoutesEnabled(builder.Environment, builder.Configuration));
    }

    [Theory]
    [InlineData("Development", null, true)]
    [InlineData("Development", false, false)]
    [InlineData("Production", null, false)]
    [InlineData("Production", false, false)]
    [InlineData("Production", true, true)]
    public void PublicInterestDefaultsToLocalDevelopment(string environment, bool? enabled, bool expected)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration["App:PublicInterest"] = enabled?.ToString();
        Assert.Equal(expected, Program.PublicInterestEnabled(builder.Environment, builder.Configuration));
    }

    [Theory]
    [InlineData("admin", "https://dev.modoclinica.com", true, false)]
    [InlineData("operator", "https://dev.modoclinica.com", true, false)]
    [InlineData("admin", "https://dev.modoclinica.com", null, true)]
    [InlineData("operator", "https://dev.modoclinica.com", false, true)]
    [InlineData("admin", "https://modoclinica.com", true, true)]
    [InlineData("operator", "http://localhost:3000", true, true)]
    [InlineData("admin", null, true, true)]
    [InlineData("reception", "https://modoclinica.com", false, false)]
    [InlineData("dentist", "https://modoclinica.com", false, false)]
    public void PrivilegedMfaExceptionRequiresTheSyntheticDevOriginAndExplicitOptIn(
        string role, string? origin, bool? passwordOnly, bool expected)
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.Configuration["App:PublicOrigin"] = origin;
        builder.Configuration["App:PasswordOnlySyntheticDev"] = passwordOnly?.ToString();

        Assert.Equal(expected, IdentityEndpoints.RequiresMfa(role, builder.Configuration));
    }

    [Theory]
    [InlineData("reception", "https://modoclinica.com", false, true)]
    [InlineData("dentist", "https://modoclinica.com", true, true)]
    [InlineData("reception", "https://dev.modoclinica.com", true, false)]
    [InlineData("dentist", "https://dev.modoclinica.com", false, true)]
    public void UniversalMfaRequiresEachRoleOutsideTheSyntheticDevException(
        string role, string origin, bool passwordOnly, bool expected)
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.Configuration["App:PublicOrigin"] = origin;
        builder.Configuration["App:PasswordOnlySyntheticDev"] = passwordOnly.ToString();
        builder.Configuration["App:RequireMfaForAll"] = "true";

        Assert.Equal(expected, IdentityEndpoints.RequiresMfa(role, builder.Configuration));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task MockBillingAndProvisioningAreOnlyPublishedWhenEnabled(bool enabled)
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.Services.AddSingleton<SessionAccess>();
        builder.Services.AddSingleton<AccountLinks>();
        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddDataProtection();
        builder.Services.AddSingleton<NpgsqlDataSource>(_ =>
            throw new InvalidOperationException("Endpoint discovery does not need a database."));
        await using var app = builder.Build();
        var api = app.MapGroup("/api/v1");

        api.MapAccessManagement(enabled);
        api.MapBilling(enabled);
        api.MapInterests(enabled);

        var routes = ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Select(endpoint => endpoint.RoutePattern.RawText)
            .ToList();
        Assert.Contains("/api/v1/clinic/users", routes);
        Assert.Contains("/api/v1/plans", routes);
        Assert.Contains("/api/v1/operations/interests", routes);
        Assert.Equal(enabled, routes.Contains("/api/v1/interests"));
        Assert.Equal(enabled, routes.Contains("/api/v1/operations/clinics"));
        Assert.Equal(enabled, routes.Contains("/api/v1/operations/clinics/{clinicId:guid}/subscription"));
    }
}
