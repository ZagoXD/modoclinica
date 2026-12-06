using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Odonto.Api.Billing;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class MercadoPagoProviderTests
{
    private static readonly CheckoutRecord Attempt =
        new(Guid.Parse("00000000-0000-0000-0000-000000000011"), Guid.NewGuid(), 1, "solo",
            7900, "test_payer@testuser.com", "creating", null, null);
    private static readonly Uri Dev = new("https://dev.modoclinica.com/");

    [Theory]
    [InlineData("{\"id\":7,\"tags\":[\"test_user\"]}", true, false)]
    [InlineData("{\"id\":7,\"tags\":[]}", false, false)]
    [InlineData("{\"id\":7}", false, false)]
    [InlineData("{\"id\":8,\"tags\":[\"test_user\"]}", false, false)]
    [InlineData("null", false, false)]
    [InlineData("", false, true)]
    public async Task CreationVerifiesTheSellerAndProducesTheHostedRequest(string identity, bool creates, bool fails)
    {
        using var transport = new FixtureTransport((request, call) =>
        {
            Assert.Equal("Bearer fixture-token", request.Headers.Authorization?.ToString());
            if (call == 1)
            {
                Assert.Equal(HttpMethod.Get, request.Method);
                Assert.Equal("/users/me", request.RequestUri!.AbsolutePath);
                return fails ? Reply(HttpStatusCode.Unauthorized, "{}") : Reply(HttpStatusCode.OK, identity);
            }

            Assert.Equal(HttpMethod.Post, request.Method);
            Assert.Equal("/preapproval", request.RequestUri!.AbsolutePath);
            using var body = JsonDocument.Parse(request.Content!.ReadAsStream());
            var data = body.RootElement;
            Assert.Equal("pending", data.GetProperty("status").GetString());
            Assert.Equal("test_payer@testuser.com", data.GetProperty("payer_email").GetString());
            Assert.Equal(Attempt.Id, data.GetProperty("external_reference").GetGuid());
            Assert.Equal("https://dev.modoclinica.com/painel", data.GetProperty("back_url").GetString());
            Assert.Equal(79m, data.GetProperty("auto_recurring").GetProperty("transaction_amount").GetDecimal());
            Assert.Equal("BRL", data.GetProperty("auto_recurring").GetProperty("currency_id").GetString());
            return Reply(HttpStatusCode.Created, """{"id":"test-id","init_point":"https://www.mercadopago.com.br/subscriptions/checkout"}""");
        });
        using var http = Client(transport);
        var provider = new MercadoPagoTest(http, Configuration());

        if (creates)
        {
            Assert.Equal("test-id", (await provider.Create(Attempt, Dev, default))?.Id);
        }
        else
        {
            var error = await Assert.ThrowsAsync<ApiException>(() => provider.Create(Attempt, Dev, default));
            Assert.Equal("checkout_test_identity", error.Code);
        }
        Assert.Equal(creates ? 2 : 1, transport.Calls);
    }

    [Theory]
    [InlineData(400, "{}")]
    [InlineData(201, "null")]
    [InlineData(201, "{\"id\":\"\",\"init_point\":\"https://mercadopago.com.br/checkout\"}")]
    [InlineData(201, "{\"id\":\"test-id\",\"init_point\":\"https://outside.example.test\"}")]
    public async Task AnUnavailableOrUnexpectedProviderLinkIsNeverReturned(int status, string body)
    {
        using var transport = new FixtureTransport((_, call) => call == 1
            ? Reply(HttpStatusCode.OK, """{"id":7,"tags":["test_user"]}""") : Reply((HttpStatusCode)status, body));
        using var http = Client(transport);
        Assert.Null(await new MercadoPagoTest(http, Configuration()).Create(Attempt, Dev, default));
    }

    [Fact]
    public async Task MissingTokenStopsBeforeUsingTheNetwork()
    {
        using var transport = new FixtureTransport((_, _) => throw new InvalidOperationException("No outbound request expected."));
        using var http = Client(transport);
        var registration = Configuration();
        registration["Billing:TestAccessToken"] = null;
        var error = await Assert.ThrowsAsync<ApiException>(() => new MercadoPagoTest(http, registration).Create(Attempt, Dev, default));
        Assert.Equal("checkout_unavailable", error.Code);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("  ")]
    public async Task MissingTestSellerStopsBeforeUsingTheNetwork(string? seller)
    {
        using var transport = new FixtureTransport((_, _) => throw new InvalidOperationException("No outbound request expected."));
        using var http = Client(transport);
        var registration = Configuration();
        registration["Billing:TestSellerId"] = seller;
        var error = await Assert.ThrowsAsync<ApiException>(() => new MercadoPagoTest(http, registration).Create(Attempt, Dev, default));

        Assert.Equal("checkout_test_identity", error.Code);
        Assert.Equal(0, transport.Calls);
    }

    private static HttpClient Client(HttpMessageHandler handler) =>
        new(handler, disposeHandler: false) { BaseAddress = new Uri("https://api.mercadopago.com/") };

    private static ConfigurationManager Configuration() => new()
    {
        ["Billing:TestAccessToken"] = "fixture-token",
        ["Billing:TestSellerId"] = "7"
    };

    private static HttpResponseMessage Reply(HttpStatusCode status, string body) =>
        new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    private sealed class FixtureTransport(Func<HttpRequestMessage, int, HttpResponseMessage> prepare) : HttpMessageHandler
    {
        internal int Calls { get; private set; }
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(prepare(request, ++Calls));
    }
}
