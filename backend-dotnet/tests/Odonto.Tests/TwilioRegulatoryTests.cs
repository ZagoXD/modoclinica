using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Odonto.Api.Infrastructure;
using Odonto.Api.Messaging;
using Xunit;

namespace Odonto.Tests;

public sealed class TwilioRegulatoryTests
{
    private static readonly Guid Clinic = Guid.Parse("a42bf112-7357-4350-9803-c563a9e38732");
    private const string Bundle = "BU22222222222222222222222222222222";

    [Theory]
    [InlineData(null, "synthetic", false)]
    [InlineData("AC123", "synthetic", false)]
    [InlineData("PN11111111111111111111111111111111", "synthetic", false)]
    [InlineData("ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", "synthetic", false)]
    [InlineData("AC11111111111111111111111111111111", " ", false)]
    [InlineData("AC11111111111111111111111111111111", "synthetic", true)]
    public async Task CredentialsAreScopedToTheExactTenant(string? account, string? secret, bool enabled)
    {
        var config = Configuration();
        config[$"TwilioRegulatory:Clinics:{Clinic:N}:AccountSid"] = account;
        config[$"TwilioRegulatory:Clinics:{Clinic:N}:AuthToken"] = secret;
        using var client = Client(_ => Response(new { status = "twilio-approved" }));
        var provider = new TwilioRegulatory(client, config, new Environment());
        Assert.Equal(enabled, provider.Enabled(Clinic));
        Assert.Equal(enabled, provider.CanBuy(Clinic));
        Assert.False(provider.Enabled(Guid.Empty));
        if (enabled)
        {
            Assert.Equal("approved", (await provider.Review(Clinic, Bundle, CancellationToken.None)).State);
        }
        else
        {
            var problem = await Assert.ThrowsAsync<ApiException>(() => provider.Review(Clinic, Bundle, CancellationToken.None));
            Assert.Equal("regulatory_unavailable", problem.Code);
        }
    }

    [Theory]
    [InlineData("twilio-approved", "approved", "2027-12-01T14:00:00Z")]
    [InlineData("twilio-rejected", "rejected", null)]
    [InlineData("draft", "review", null)]
    [InlineData("pending-review", "checking", null)]
    public async Task AcceptedStatusAndExpiryComeFromTwilio(string remote, string visible, string? expires)
    {
        using var client = Client(request =>
        {
            Assert.Equal("numbers.twilio.com", request.RequestUri!.Host);
            Assert.Equal("Basic", request.Headers.Authorization?.Scheme);
            return Response(new { status = remote, valid_until = expires });
        });
        var provider = new TwilioRegulatory(client, Configuration(), new Environment());
        var status = await provider.Review(Clinic, Bundle, CancellationToken.None);
        Assert.Equal(visible, status.State);
        Assert.Equal(expires is null ? null : DateTimeOffset.Parse(expires, System.Globalization.CultureInfo.InvariantCulture),
            status.ValidUntil);
    }

    [Theory]
    [InlineData("local", "USD", "4", true)]
    [InlineData("local", "BRL", "4", false)]
    [InlineData("mobile", "USD", "4", false)]
    [InlineData("local", "USD", "invalid", false)]
    [InlineData("local", "USD", "0", false)]
    [InlineData("local", "USD", "11", false)]
    public async Task PurchaseRequiresAVerifiedProviderCost(string type, string currency, string price, bool valid)
    {
        using var client = Client(request =>
        {
            Assert.Equal("pricing.twilio.com", request.RequestUri!.Host);
            return Response(new
            {
                price_unit = currency,
                phone_number_prices = new[] { new { number_type = type, current_price = price } }
            });
        });
        var provider = new TwilioRegulatory(client, Configuration(), new Environment());
        if (valid)
        {
            await provider.RequirePurchaseBudget(Clinic, CancellationToken.None);
        }
        else
        {
            var error = await Assert.ThrowsAsync<ApiException>(() => provider.RequirePurchaseBudget(Clinic, CancellationToken.None));
            Assert.Equal("line_cost_limit", error.Code);
        }
    }

    [Theory]
    [InlineData("no_inventory", null)]
    [InlineData("same_order", "PN77777777777777777777777777777777")]
    [InlineData("different_order", "line_provider_owned")]
    public async Task RecoveryUsesPhoneNumberAndExactOrderId(string state, string? expected)
    {
        const string number = "+551633334444";
        var order = Guid.NewGuid();
        using var client = Client(request =>
        {
            Assert.Contains("PhoneNumber=%2B551633334444", request.RequestUri!.Query);
            var item = new
            {
                sid = "PN" + new string('7', 32),
                phone_number = number,
                friendly_name = state == "same_order" ? order.ToString("D") : Guid.Empty.ToString("D")
            };
            return Response(new { incoming_phone_numbers = state == "no_inventory" ? [] : new[] { item } });
        });
        var provider = new TwilioRegulatory(client, Configuration(), new Environment());
        if (state == "different_order")
        {
            var error = await Assert.ThrowsAsync<ApiException>(() =>
                provider.FindPurchasedNumber(Clinic, order, number, CancellationToken.None));
            Assert.Equal(expected, error.Code);
        }
        else
        {
            Assert.Equal(expected, await provider.FindPurchasedNumber(Clinic, order, number, CancellationToken.None));
        }
    }

    [Fact]
    public async Task UnavailableAndAmbiguousProviderResponsesFailClosed()
    {
        using var missing = Client(_ => Response(new { results = Array.Empty<object>() }));
        var provider = new TwilioRegulatory(missing, Configuration(), new Environment());
        Assert.Equal(503, (await Assert.ThrowsAsync<ApiException>(() =>
            provider.Requirements(Clinic, CancellationToken.None))).Status);
        using var invalid = Client(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{") });
        Assert.Equal(503, (await Assert.ThrowsAsync<ApiException>(() =>
            new TwilioRegulatory(invalid, Configuration(), new Environment()).Review(Clinic, Bundle, CancellationToken.None))).Status);
        using var offline = Client(_ => throw new HttpRequestException());
        Assert.Equal(503, (await Assert.ThrowsAsync<ApiException>(() =>
            new TwilioRegulatory(offline, Configuration(), new Environment()).Review(Clinic, Bundle, CancellationToken.None))).Status);
    }

    [Theory]
    [InlineData("image/png", "documento.png", true)]
    [InlineData("image/jpeg", "documento.jpg", false)]
    public async Task DocumentUploadUsesNeutralNamesAndValidatesTheReturnedSid(string type, string safeName, bool valid)
    {
        var uploads = 0;
        using var client = Client(request =>
        {
            if (request.RequestUri!.Host == "numbers-upload.twilio.com")
            {
                uploads++;
                var parts = Assert.IsType<MultipartFormDataContent>(request.Content);
                Assert.Contains(parts, item => item.Headers.ContentDisposition?.FileName == safeName);
                Assert.DoesNotContain(parts, item => item.Headers.ContentDisposition?.FileName == "documento-original");
                return valid ? Response(new { sid = "RD" + new string('6', 32) }) : Response(new { sid = "invalid" });
            }
            return Response(new { });
        });
        var provider = new TwilioRegulatory(client, Configuration(), new Environment());
        using var stream = new MemoryStream(new byte[8]);
        var file = new FormFile(stream, 0, stream.Length, "file", "documento-original")
        {
            Headers = new HeaderDictionary(),
            ContentType = type,
        };
        var option = new TwilioRegulatory.DocumentOption("utility_bill", "Conta", []);
        if (valid)
        {
            await provider.UploadDocument(Clinic, Guid.Empty, Bundle, option, [], file, CancellationToken.None);
        }
        else
        {
            Assert.Equal(503, (await Assert.ThrowsAsync<ApiException>(() =>
                provider.UploadDocument(Clinic, Guid.Empty, Bundle, option, [], file, CancellationToken.None))).Status);
        }
        Assert.Equal(1, uploads);
    }

    [Fact]
    public async Task UnexpectedPhoneNumberCannotBeAttachedToTheOrder()
    {
        using var client = Client(_ => Response(new { phone_number = "+551633334443" }));
        var provider = new TwilioRegulatory(client, Configuration(), new Environment());
        Assert.Equal(503, (await Assert.ThrowsAsync<ApiException>(() =>
            provider.Buy(Clinic, Guid.Empty, "+551633334444", new(Bundle, "AD" + new string('4', 32)), CancellationToken.None))).Status);
    }

    private static IConfigurationRoot Configuration() => new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        [$"TwilioRegulatory:Clinics:{Clinic:N}:AccountSid"] = "AC11111111111111111111111111111111",
        [$"TwilioRegulatory:Clinics:{Clinic:N}:AuthToken"] = "synthetic",
        [$"TwilioRegulatory:Clinics:{Clinic:N}:PurchasesEnabled"] = "true",
        [$"TwilioRegulatory:Clinics:{Clinic:N}:MaximumProviderMonthlyUsd"] = "5"
    }).Build();

    private static HttpResponseMessage Response(object body) => new(HttpStatusCode.OK) { Content = JsonContent.Create(body) };
    private static HttpClient Client(Func<HttpRequestMessage, HttpResponseMessage> handler) => new(new Handler(handler));
    private sealed class Handler(Func<HttpRequestMessage, HttpResponseMessage> handler) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(handler(request));
    }

    private sealed class Environment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Production";
        public string ApplicationName { get; set; } = "Tests";
        public string ContentRootPath { get; set; } = "";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
