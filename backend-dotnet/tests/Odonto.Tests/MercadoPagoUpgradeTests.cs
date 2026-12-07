using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Odonto.Api.Billing;
using Xunit;

namespace Odonto.Tests;

public sealed class MercadoPagoUpgradeTests
{
    private static readonly Guid Id = Guid.Parse("1ab0b34f-cc3e-4567-82c3-ea3550578309");
    private const string ProviderId = "sandbox-contract";

    [Fact]
    public async Task LiveCheckoutRequiresLiveSellerAndUsesProductionOrigin()
    {
        var calls = 0;
        using var client = new HttpClient(new Handler(async (request, token) =>
        {
            Assert.Equal("live-synthetic", request.Headers.Authorization?.Parameter);
            if (++calls == 1)
            {
                return Reply(new { id = 7, tags = Array.Empty<string>() });
            }
            using var doc = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(token));
            Assert.Equal("https://modoclinica.com/painel", doc.RootElement.GetProperty("back_url").GetString());
            Assert.Equal("Modo Clínica · assinatura", doc.RootElement.GetProperty("reason").GetString());
            return Reply(new { id = ProviderId });
        }))
        { BaseAddress = new Uri("https://api.mercadopago.com/") };
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["App:PublicOrigin"] = "https://modoclinica.com",
            ["Billing:CheckoutMode"] = "live",
            ["Billing:LiveEnabled"] = "true",
            ["Billing:LivePublicKey"] = "synthetic",
            ["Billing:LiveAccessToken"] = "live-synthetic",
            ["Billing:LiveWebhookSecret"] = "synthetic",
            ["Billing:LiveSellerId"] = "7"
        }).Build();
        var provider = new MercadoPagoTest(client, config);
        var current = new CheckoutRecord(Id, Guid.Empty, 2, "solo", 7900, "buyer@example.test", "creating", null, null);
        var result = await provider.Create(current, new Uri("https://modoclinica.com"), CancellationToken.None, "synthetic_token");
        Assert.Equal(ProviderId, result?.Id);
        Assert.Equal(2, calls);
    }

    [Theory]
    [InlineData("source_missing", false, false)]
    [InlineData("source_wrong_provider", false, false)]
    [InlineData("source_wrong_seller", false, false)]
    [InlineData("source_wrong_reference", false, false)]
    [InlineData("source_bad_reference", false, false)]
    [InlineData("source_not_authorized", false, false)]
    [InlineData("source_missing_terms", false, false)]
    [InlineData("source_currency", false, false)]
    [InlineData("source_price_changed", false, false)]
    [InlineData("already_updated", true, false)]
    [InlineData("provider_down", false, true)]
    [InlineData("response_wrong_id", false, true)]
    [InlineData("response_missing_terms", false, true)]
    [InlineData("response_wrong_currency", false, true)]
    [InlineData("response_wrong_price", false, true)]
    [InlineData("success", true, true)]
    public async Task RepricingChecksBothProviderReadAndWrite(string scenario, bool expected, bool writes)
    {
        var put = 0;
        using var client = new HttpClient(new Handler(async (request, token) =>
        {
            if (request.RequestUri!.AbsolutePath == "/users/me")
            {
                return Reply(new { id = 7, tags = new[] { "test_user" } });
            }
            Assert.Equal("/preapproval/" + ProviderId, request.RequestUri.AbsolutePath);
            if (request.Method == HttpMethod.Get)
            {
                if (scenario == "source_missing")
                {
                    return new HttpResponseMessage(HttpStatusCode.NotFound);
                }
                return Reply(new
                {
                    id = scenario == "source_wrong_provider" ? "wrong" : ProviderId,
                    collector_id = scenario == "source_wrong_seller" ? 8 : 7,
                    external_reference = scenario switch
                    {
                        "source_wrong_reference" => Guid.Empty.ToString("D"),
                        "source_bad_reference" => "invalid",
                        _ => Id.ToString("D"),
                    },
                    status = scenario == "source_not_authorized" ? "pending" : "authorized",
                    auto_recurring = scenario == "source_missing_terms" ? null : new
                    {
                        transaction_amount = scenario switch { "already_updated" => 149, "source_price_changed" => 99, _ => 79 },
                        currency_id = scenario == "source_currency" ? "USD" : "BRL",
                    },
                });
            }

            put++;
            using var payload = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(token));
            Assert.Equal(149m, payload.RootElement.GetProperty("auto_recurring").GetProperty("transaction_amount").GetDecimal());
            if (scenario == "provider_down")
            {
                return new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
            }
            return Reply(new
            {
                id = scenario == "response_wrong_id" ? "wrong" : ProviderId,
                collector_id = 7,
                external_reference = Id,
                status = "authorized",
                auto_recurring = scenario == "response_missing_terms" ? null : new
                {
                    transaction_amount = scenario == "response_wrong_price" ? 150 : 149,
                    currency_id = scenario == "response_wrong_currency" ? "USD" : "BRL"
                },
            });
        }))
        { BaseAddress = new Uri("https://api.mercadopago.com/") };
        var provider = new MercadoPagoTest(client, new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Billing:TestSellerId"] = "7",
            ["Billing:TestAccessToken"] = "synthetic"
        }).Build());
        var current = new CheckoutRecord(Id, Guid.Empty, 2, "solo", 7900, "buyer@testuser.com", "approved", ProviderId, null);
        Assert.Equal(expected, await provider.ApplyUpgrade(current, 14900, CancellationToken.None));
        Assert.Equal(writes ? 1 : 0, put);
    }

    private static HttpResponseMessage Reply(object data) => new(HttpStatusCode.OK) { Content = JsonContent.Create(data) };
    private sealed class Handler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> callback) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            callback(request, cancellationToken);
    }
}
