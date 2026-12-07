using System.Net;
using Microsoft.Extensions.Configuration;
using Odonto.Api.Infrastructure;
using Odonto.Api.Messaging;
using Xunit;

namespace Odonto.Tests;

public sealed class TwilioLineQuoteTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("1")]
    [InlineData("01")]
    [InlineData("1A")]
    public async Task RejectsInvalidAreaBeforeRequestingInventory(string? area)
    {
        var clients = new Clients(_ => throw new InvalidOperationException());
        var error = await Assert.ThrowsAsync<ApiException>(() => TwilioLineQuotes.Lookup(area, Config(), clients, CancellationToken.None));
        Assert.Equal("invalid_area_code", error.Code);
    }

    [Theory]
    [InlineData(null, "fixture")]
    [InlineData("XX00000000000000000000000000000000", "fixture")]
    [InlineData("ACxxxxx000000000000000000000000000", "fixture")]
    [InlineData("AC00000000000000000000000000000000", null)]
    public async Task RequiresUsableInventoryCredentials(string? account, string? token)
    {
        var config = Config();
        config["WhatsApp:AccountSid"] = account;
        config["WhatsApp:AuthToken"] = token;
        var clients = new Clients(_ => throw new InvalidOperationException());
        Assert.Equal(503, (await Assert.ThrowsAsync<ApiException>(() => Lookup(config, clients))).Status);
    }

    [Fact]
    public async Task FiltersOtherAreaMalformedAndMissingNumbersBeforeSelecting()
    {
        var clients = new Clients(request => request.RequestUri!.Host == "pricing.twilio.com"
            ? Price("USD", "4.25")
            : Reply("""{"available_phone_numbers":[{"phone_number":null},{"phone_number":"+551123980421"},{"phone_number":"+55162398A421"},{"phone_number":"+551623980421"}]}"""));
        Assert.Equal(new TwilioLineQuote("+551623980421", 4.25m, "USD"), await Lookup(Config(), clients));
    }

    [Theory]
    [InlineData("USD", "0")]
    [InlineData("USD", "1001")]
    [InlineData("USD", "4.251")]
    [InlineData("USD", "unknown")]
    [InlineData("BRL", "4.25")]
    public async Task RejectsInvalidProviderPrices(string currency, string price)
    {
        var clients = new Clients(request => request.RequestUri!.Host == "pricing.twilio.com" ? Price(currency, price) : Stock());
        Assert.Equal("line_provider_unavailable", (await Assert.ThrowsAsync<ApiException>(() => Lookup(Config(), clients))).Code);
    }

    [Theory]
    [InlineData("{\"available_phone_numbers\":[]}", "line_stock_unavailable")]
    [InlineData("{malformed", "line_provider_unavailable")]
    public async Task DistinguishesStockShortageFromProviderFailure(string response, string code)
    {
        var clients = new Clients(_ => Reply(response));
        Assert.Equal(code, (await Assert.ThrowsAsync<ApiException>(() => Lookup(Config(), clients))).Code);
    }

    [Fact]
    public async Task RejectsPriceResponseWithoutLocalNumbers()
    {
        var clients = new Clients(request => request.RequestUri!.Host == "pricing.twilio.com"
            ? Reply("""{"price_unit":"USD","phone_number_prices":[{"number_type":"mobile","current_price":"4.25"}]}""") : Stock());
        Assert.Equal("line_provider_unavailable", (await Assert.ThrowsAsync<ApiException>(() => Lookup(Config(), clients))).Code);
    }

    private static Task<TwilioLineQuote> Lookup(IConfiguration config, Clients clients) =>
        TwilioLineQuotes.Lookup("16", config, clients, CancellationToken.None);

    private static IConfiguration Config() => new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["WhatsApp:AccountSid"] = "AC" + new string('0', 32),
        ["WhatsApp:AuthToken"] = "fixture",
    }).Build();

    private static HttpResponseMessage Price(string currency, string price) =>
        Reply($$"""{"price_unit":"{{currency}}","phone_number_prices":[{"number_type":"local","current_price":"{{price}}"}]}""");

    private static HttpResponseMessage Stock() => Reply("""{"available_phone_numbers":[{"phone_number":"+551623980421"}]}""");

    private static HttpResponseMessage Reply(string body) => new(HttpStatusCode.OK) { Content = new StringContent(body) };

    private sealed class Clients(Func<HttpRequestMessage, HttpResponseMessage> send) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(new Handler(send)) { BaseAddress = new Uri("https://api.twilio.com") };
    }

    private sealed class Handler(Func<HttpRequestMessage, HttpResponseMessage> send) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(send(request));
    }
}
