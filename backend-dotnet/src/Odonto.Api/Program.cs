using System.Threading.RateLimiting;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Identity;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Clinics;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;
using Odonto.Api.Messaging;

var builder = WebApplication.CreateBuilder(args);
var seedDemo = Program.SeedDemoEnabled(builder.Environment, builder.Configuration);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 256 * 1024);
builder.Logging.AddFilter("Microsoft.AspNetCore", LogLevel.Warning);
builder.Services.AddOpenApi("v1", options =>
{
    options.AddDocumentTransformer((document, _, _) =>
    {
        document.Info.Title = "Modo Clínica API";
        return Task.CompletedTask;
    });
});
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<SessionAccess>();
builder.Services.AddSingleton<ClinicData>();
builder.Services.AddSingleton<IPasswordHasher<string>, PasswordHasher<string>>();
var keyStorage = builder.Configuration["App:KeyPath"];
// Keep the original application discriminator so existing protected data remains readable.
var dataProtection = builder.Services.AddDataProtection().SetApplicationName("OdontoMais");
if (!string.IsNullOrEmpty(keyStorage))
{
    dataProtection.PersistKeysToFileSystem(new DirectoryInfo(keyStorage));
}

builder.Services.AddSingleton<MailOutbox>();
builder.Services.AddSingleton<AccountLinks>();
builder.Services.AddSingleton<Mfa>();
builder.Services.AddHttpClient<MercadoPagoTest>(client =>
{
    client.BaseAddress = Program.MercadoPagoOrigin(builder.Environment, builder.Configuration);
    client.Timeout = TimeSpan.FromSeconds(8);
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddHttpClient("twilio", client =>
{
    client.BaseAddress = Program.TwilioOrigin(builder.Environment, builder.Configuration);
    client.Timeout = TimeSpan.FromSeconds(8);
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddHttpClient<TwilioRegulatory>(client => client.Timeout = TimeSpan.FromSeconds(8))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddHttpClient<DomainDns>(client =>
{
    client.BaseAddress = Program.DomainDnsOrigin(builder.Environment, builder.Configuration);
    client.Timeout = TimeSpan.FromSeconds(4);
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddHttpClient<DomainCloudflare>(client =>
{
    client.BaseAddress = Program.DomainCloudflareOrigin(builder.Environment, builder.Configuration);
    client.Timeout = TimeSpan.FromSeconds(4);
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddScoped<DomainAutomation>();
builder.Services.AddHostedService<WhatsAppDispatch>();
var checkoutMode = Checkout.Mode(builder.Environment, builder.Configuration);
if (checkoutMode is "simulator" or "test")
{
    builder.Services.AddHostedService<BillingNoticeWorker>();
}
if (Checkout.IsProviderMode(checkoutMode))
{
    builder.Services.AddHostedService<MercadoPagoInbox>();
}
builder.AddTransactionalMail();
var identityOrigin = new IdentityOrigin(builder.Configuration["App:EdgeProxyKey"]);
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("identity", context => RateLimitPartition.GetFixedWindowLimiter(
        (identityOrigin.Address(context), context.Request.Path),
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = Program.IdentityPermitLimit(builder.Environment),
            Window = TimeSpan.FromMinutes(1)
        }));
});
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(
    builder.Configuration.GetConnectionString("Odonto")
    ?? throw new InvalidOperationException("Configure ConnectionStrings:Odonto.")));
builder.Services.AddHealthChecks().AddCheck<PostgresReadiness>("postgres", tags: ["ready"]);

var app = builder.Build();
app.UseMiddleware<RequestTelemetry>();
app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/api/v1"))
    {
        context.Response.OnStarting(() =>
        {
            var headers = context.Response.Headers;
            headers.CacheControl = "no-store";
            headers.XContentTypeOptions = "nosniff";
            headers.XFrameOptions = "DENY";
            headers["Referrer-Policy"] = "no-referrer";
            return Task.CompletedTask;
        });
    }

    await next(context);
});
app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseRateLimiter();
var twilioDemo = WhatsAppDispatch.LiveEnabled(app.Configuration);
app.Use(async (context, next) =>
{
    var providerCallback = HttpMethods.IsPost(context.Request.Method) &&
        ((Checkout.IsProviderMode(checkoutMode) && context.Request.Path == MercadoPagoCallback.Path) ||
         (twilioDemo && (context.Request.Path == WhatsAppEndpoints.InboundPath ||
                        context.Request.Path == WhatsAppEndpoints.StatusPath)));
    if (context.Request.Path.StartsWithSegments("/api/v1") &&
        !providerCallback &&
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

if (seedDemo)
{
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
api.MapAccountLinks();
Mfa.Map(api);
api.MapBilling(app.Environment.IsDevelopment());
if (checkoutMode != "disabled")
{
    Checkout.Map(api, checkoutMode);
}
if (Checkout.IsProviderMode(checkoutMode))
{
    app.MapPost(MercadoPagoCallback.Path, MercadoPagoCallback.Receive);
}
if (twilioDemo)
{
    app.MapPost(WhatsAppEndpoints.InboundPath, WhatsAppEndpoints.Callback);
    app.MapPost(WhatsAppEndpoints.StatusPath, WhatsAppEndpoints.Callback);
}
if (Program.DemonstrationRoutesEnabled(app.Environment, app.Configuration))
{
    Demonstration.Map(api);
}
api.MapInterests(Program.PublicInterestEnabled(app.Environment, app.Configuration));
api.MapAccessManagement(Program.ClinicProvisioningEnabled(app.Environment, app.Configuration));
api.MapClinics();
api.MapDentists();
api.MapCatalog();
api.MapPatients();
api.MapPrices();
api.MapAvailability();
api.MapAppointments();
api.MapLifecycle();
api.MapDashboard();
api.MapGovernance();
ClinicSites.Map(api);
DomainQuotes.Map(api);
DomainRegistration.Map(api);
DomainOnboarding.Map(api);
DomainExits.Map(api);
WhatsAppEndpoints.Map(api);
TwilioLineQuotes.Map(api);
var simulateWhatsApp = WhatsAppDispatch.SimulationEnabled(app.Environment, app.Configuration);
PhoneLineOrders.Map(api, simulateWhatsApp);
LineRegulatorySubmissions.Map(api);
WhatsAppSenderLinks.Map(api);
if (simulateWhatsApp)
{
    WhatsAppQuotaEndpoints.Map(api);
}

await app.RunAsync();

public partial class Program
{
    internal static Uri DomainCloudflareOrigin(IHostEnvironment environment, IConfiguration configuration) =>
        environment.IsDevelopment() && configuration.GetValue<bool>("App:UseLocalDomainFixture")
            ? new Uri("http://provider-fixture:8080/") : new Uri("https://api.cloudflare.com/");

    internal static Uri DomainDnsOrigin(IHostEnvironment environment, IConfiguration configuration) =>
        environment.IsDevelopment() && configuration.GetValue<bool>("App:UseLocalDomainFixture")
            ? new Uri("http://provider-fixture:8080/") : new Uri("https://cloudflare-dns.com/");

    internal static Uri TwilioOrigin(IHostEnvironment environment, IConfiguration configuration) =>
        environment.IsDevelopment() && configuration.GetValue<bool>("WhatsApp:UseLocalProviderFixture")
            ? new Uri("http://provider-fixture:8080/") : new Uri("https://api.twilio.com/");

    internal static Uri MercadoPagoOrigin(IHostEnvironment environment, IConfiguration configuration) =>
        environment.IsDevelopment() && configuration.GetValue<bool>("Billing:UseLocalProviderFixture")
            ? new Uri("http://provider-fixture:8080/") : new Uri("https://api.mercadopago.com/");

    internal static int IdentityPermitLimit(IHostEnvironment environment) => environment.IsDevelopment() ? 20 : 12;

    internal static bool SeedDemoEnabled(IHostEnvironment environment, IConfiguration configuration)
    {
        var enabled = configuration.GetValue("Database:SeedDemo", false);
        if (enabled && !environment.IsDevelopment())
        {
            throw new InvalidOperationException("Demo data requires the Development environment.");
        }

        return enabled;
    }

    internal static bool DemonstrationRoutesEnabled(IHostEnvironment environment, IConfiguration configuration) =>
        environment.IsDevelopment() || configuration.GetValue<Guid?>("App:DemoClinicId").HasValue;

    internal static bool ClinicProvisioningEnabled(IHostEnvironment environment, IConfiguration configuration) =>
        environment.IsDevelopment() || configuration.GetValue("App:ClinicProvisioning", false);

    internal static bool PublicInterestEnabled(IHostEnvironment environment, IConfiguration configuration) =>
        configuration.GetValue("App:PublicInterest", environment.IsDevelopment());
}

public sealed record ApiVersion(string Version);
