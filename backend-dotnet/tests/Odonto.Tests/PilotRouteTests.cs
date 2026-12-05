using Microsoft.AspNetCore.Builder;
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
