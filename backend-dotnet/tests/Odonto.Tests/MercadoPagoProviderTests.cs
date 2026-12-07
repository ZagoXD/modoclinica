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

    [Theory]
    [InlineData("null", "Pending")]
    [InlineData("{}", "Pending")]
    [InlineData("{\"id\":\"expected\"}", "Pending")]
    [InlineData("{\"id\":\"expected\",\"external_reference\":\"00000000-0000-0000-0000-000000000011\"}", "Pending")]
    [InlineData("{\"id\":\"another\",\"external_reference\":\"00000000-0000-0000-0000-000000000011\",\"collector_id\":7}", "Review")]
    [InlineData("{\"id\":\"expected\",\"external_reference\":\"00000000-0000-0000-0000-000000000011\",\"collector_id\":8}", "Review")]
    [InlineData("{\"id\":\"expected\",\"external_reference\":\"wrong\",\"collector_id\":7}", "Review")]
    [InlineData("{\"id\":\"expected\",\"external_reference\":\"00000000-0000-0000-0000-000000000012\",\"collector_id\":7}", "Review")]
    [InlineData("{\"id\":\"expected\",\"external_reference\":\"00000000-0000-0000-0000-000000000011\",\"collector_id\":7,\"status\":\"unknown\"}", "Pending")]
    public async Task OnlyAnIdentifiedActiveTestSubscriptionCanBeChanged(string contract, string expected)
    {
        using var transport = new FixtureTransport((request, call) =>
        {
            Assert.Equal(HttpMethod.Get, request.Method);
            return call == 1 ? Reply(HttpStatusCode.OK, """{"id":7,"tags":["test_user"]}""") : Reply(HttpStatusCode.OK, contract);
        });
        using var http = Client(transport);
        var decision = await new MercadoPagoTest(http, Configuration()).Cancel(Attempt.Id, "expected", default);

        Assert.Equal(expected, decision.ToString());
        Assert.Equal(2, transport.Calls);
    }

    [Theory]
    [InlineData("canceled")]
    [InlineData("cancelled")]
    public async Task ConfirmedExternalCancellationDoesNotSendAnotherPut(string providerStatus)
    {
        using var transport = new FixtureTransport((request, call) =>
        {
            Assert.Equal(HttpMethod.Get, request.Method);
            return call == 1 ? Reply(HttpStatusCode.OK, """{"id":7,"tags":["test_user"]}""") :
                SubscriptionResponse(HttpStatusCode.OK, providerStatus);
        });
        using var http = Client(transport);

        Assert.Equal(ProviderCancellation.Confirmed,
            await new MercadoPagoTest(http, Configuration()).Cancel(Attempt.Id, "expected", default));
        Assert.Equal(2, transport.Calls);
    }

    [Theory]
    [InlineData("authorized", "cancelled", 200, "Confirmed")]
    [InlineData("authorized", "canceled", 200, "Confirmed")]
    [InlineData("pending", "authorized", 200, "Eligible")]
    [InlineData("paused", "canceled", 503, "Pending")]
    public async Task CancellationSendsTheProviderTermAndChecksTheResponse(
        string currentStatus, string responseStatus, int statusCode, string expected)
    {
        using var transport = new FixtureTransport((request, call) =>
        {
            Assert.Equal("Bearer fixture-token", request.Headers.Authorization?.ToString());
            if (call == 1)
            {
                Assert.Equal("/users/me", request.RequestUri!.AbsolutePath);
                return Reply(HttpStatusCode.OK, """{"id":7,"tags":["test_user"]}""");
            }

            Assert.Equal("/preapproval/expected", request.RequestUri!.AbsolutePath);
            if (call == 2)
            {
                Assert.Equal(HttpMethod.Get, request.Method);
                return SubscriptionResponse(HttpStatusCode.OK, currentStatus);
            }

            Assert.Equal(HttpMethod.Put, request.Method);
            using var body = JsonDocument.Parse(request.Content!.ReadAsStream());
            Assert.Equal("cancelled", body.RootElement.GetProperty("status").GetString());
            Assert.Single(body.RootElement.EnumerateObject());
            return SubscriptionResponse((HttpStatusCode)statusCode, responseStatus);
        });
        using var http = Client(transport);

        var decision = await new MercadoPagoTest(http, Configuration()).Cancel(Attempt.Id, "expected", default);
        Assert.Equal(expected, decision.ToString());
        Assert.Equal(3, transport.Calls);
    }

    [Theory]
    [InlineData("Pending", "pending", 1, "pending")]
    [InlineData("Pending", "pending", 12, "review")]
    [InlineData("Eligible", "approved", 11, "pending")]
    [InlineData("Review", "approved", 1, "review")]
    [InlineData("Confirmed", "pending", 1, "cancelled")]
    [InlineData("Pending", "cancelled", 1, "cancelled")]
    public void CancellationOutcomePreservesAnExistingConfirmationAndBoundsRetries(
        string decision, string current, int attempts, string expected) =>
        Assert.Equal(expected, CheckoutCancellationWorker.Outcome(Enum.Parse<ProviderCancellation>(decision), current, attempts));

    private static HttpResponseMessage SubscriptionResponse(HttpStatusCode code, string status) =>
        Reply(code, $$"""{"id":"expected","collector_id":7,"external_reference":"{{Attempt.Id}}","status":"{{status}}"}""");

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
