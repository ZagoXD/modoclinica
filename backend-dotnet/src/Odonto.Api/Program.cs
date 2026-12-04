using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Npgsql;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddOpenApi("v1");
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<SessionAccess>();
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(
    builder.Configuration.GetConnectionString("Odonto")
    ?? throw new InvalidOperationException("Configure ConnectionStrings:Odonto.")));
builder.Services.AddHealthChecks().AddCheck<PostgresReadiness>("postgres", tags: ["ready"]);

var app = builder.Build();
app.UseExceptionHandler();
app.UseStatusCodePages();

if (app.Configuration.GetValue("Database:ApplyMigrations", false))
{
    await DatabaseMigrations.ApplyAsync(app.Services.GetRequiredService<NpgsqlDataSource>());
}

if (app.Configuration.GetValue("Database:SeedDemo", false))
{
    if (!app.Environment.IsDevelopment())
    {
        throw new InvalidOperationException("Demo data requires the Development environment.");
    }

    await DemoSeed.ApplyAsync(app.Services.GetRequiredService<NpgsqlDataSource>());
}

app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false });
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = x => x.Tags.Contains("ready") });
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.MapGroup("/api/v1").MapGet("/version", () => TypedResults.Ok(new ApiVersion("v1")))
    .WithName("GetApiVersion");

await app.RunAsync();

public partial class Program;
public sealed record ApiVersion(string Version);
