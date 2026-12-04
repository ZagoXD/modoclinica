using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Identity;
using Npgsql;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddOpenApi("v1");
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<SessionAccess>();
builder.Services.AddSingleton<IPasswordHasher<string>, PasswordHasher<string>>();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("identity", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress,
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 12, Window = TimeSpan.FromMinutes(1) }));
});
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(
    builder.Configuration.GetConnectionString("Odonto")
    ?? throw new InvalidOperationException("Configure ConnectionStrings:Odonto.")));
builder.Services.AddHealthChecks().AddCheck<PostgresReadiness>("postgres", tags: ["ready"]);

var app = builder.Build();
app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseRateLimiter();
app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/api/v1") &&
        !(HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method) ||
          HttpMethods.IsOptions(context.Request.Method)) &&
        context.Request.Headers["X-Odonto-Request"] != "1")
    {
        throw ApiException.Forbidden();
    }

    await next(context);
});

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

var api = app.MapGroup("/api/v1");
api.MapGet("/version", () => TypedResults.Ok(new ApiVersion("v1"))).WithName("GetApiVersion");
api.MapIdentity();

await app.RunAsync();

public partial class Program;
public sealed record ApiVersion(string Version);
