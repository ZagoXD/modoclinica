using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Odonto.Api.Billing;
using Odonto.Api.Infrastructure;
using Odonto.Api.Messaging;
using Xunit;

namespace Odonto.Tests;

public sealed class CommercialFlowTests
{
    [Theory]
    [InlineData("requested", 0, true)]
    [InlineData("offered", 1, true)]
    [InlineData("accepted", 1, false)]
    [InlineData("accepted", 0, true)]
    [InlineData("provisioned", -1, false)]
    public void ACommercialQuoteCanOnlyBeReplacedWhileOpenOrExpired(string state, int expiryHours, bool expected)
    {
        var now = DateTimeOffset.Parse("2026-12-04T00:00:00Z", System.Globalization.CultureInfo.InvariantCulture);
        Assert.Equal(expected, PhoneLineOrders.CanReplaceCommercialQuote(state, now.AddHours(expiryHours).UtcDateTime, now));
    }

    [Theory]
    [InlineData(null, null, null)]
    [InlineData(null, false, null)]
    [InlineData(null, true, 4900)]
    [InlineData(4700, false, 4700)]
    [InlineData(4700, true, 4700)]
    public void UpgradesPreserveTheSitePriceWhenAlreadyContracted(int? existing, bool? requested, int? expected)
    {
        Assert.Equal(expected, PlanUpgrades.SiteAmount(existing, requested));
    }

    [Theory]
    [InlineData(true, true, "BRL", 7, true)]
    [InlineData(true, false, "BRL", 7, false)]
    [InlineData(false, true, "BRL", 7, true)]
    [InlineData(false, false, "USD", 7, false)]
    [InlineData(false, false, "BRL", 8, false)]
    public void PaymentsMustMatchEnvironmentCurrencyAndSeller(bool live, bool proofIsLive, string currency,
        long seller, bool expected)
    {
        var payment = new MercadoPagoCallback.TestPayment("approved", proofIsLive, seller, currency, 79, null);
        Assert.Equal(expected, MercadoPagoInbox.PaymentEnvironmentMatches(payment, "7", live));
        Assert.Equal(!live && proofIsLive, MercadoPagoInbox.NeedsLegacyBuyerProof(payment, live));
        Assert.Equal(live ? "mp-live:42" : "mp-test:42", MercadoPagoInbox.PaymentKey("42", live));
    }

    [Theory]
    [InlineData(79, null, true)]
    [InlineData(78, null, false)]
    [InlineData(149, "scheduled", true)]
    [InlineData(149, "review", true)]
    [InlineData(149, "applied", false)]
    [InlineData(150, "scheduled", false)]
    public void ConfirmedPriceCanMatchOnlyTheOriginalOrAcceptedUpgrade(int amount, string? state, bool expected)
    {
        var upgrade = state is null ? null : new PlanUpgradeView(Guid.Empty, "clinic", 2, 14900, null, state);
        Assert.Equal(expected, MercadoPagoInbox.AmountMatches(amount, 7900, upgrade));
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData("Billing:CheckoutMode", false)]
    [InlineData("App:PublicOrigin", false)]
    [InlineData("Billing:LiveEnabled", false)]
    [InlineData("Billing:LiveAccessToken", false)]
    [InlineData("Billing:LivePublicKey", false)]
    [InlineData("Billing:LiveWebhookSecret", false)]
    [InlineData("Billing:LiveSellerId", false)]
    public void LiveBillingNeedsExplicitAndCompleteConfiguration(string? missing, bool expected)
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Billing:CheckoutMode"] = "live",
            ["App:PublicOrigin"] = "https://modoclinica.com",
            ["Billing:LiveEnabled"] = "true",
            ["Billing:LiveAccessToken"] = "synthetic",
            ["Billing:LivePublicKey"] = "public-synthetic",
            ["Billing:LiveWebhookSecret"] = "webhook-synthetic",
            ["Billing:LiveSellerId"] = "123",
            ["Billing:TestSellerId"] = "124"
        }).Build();
        if (missing is not null)
        {
            config[missing] = null;
        }
        Assert.Equal(expected, Checkout.LiveConfigured(config));
        Assert.Equal(expected ? "123" : "124", Checkout.ProviderSetting(config, "SellerId"));
        Assert.Equal(expected ? "live" : "disabled", Checkout.Mode(new ProductionEnvironment(), config));
        Assert.Equal(expected, Checkout.IsProviderMode(Checkout.Mode(new ProductionEnvironment(), config)));
    }

    [Theory]
    [InlineData(false, null, false, true, false)]
    [InlineData(false, "CORTESIA30", true, true, false)]
    [InlineData(true, null, false, false, true)]
    [InlineData(true, null, true, false, true)]
    [InlineData(true, "CORTESIA30", false, true, true)]
    [InlineData(true, "CORTESIA30", true, true, false)]
    public void DemoBillingRequiresAnExplicitCouponConversion(bool demo, string? code,
        bool conversion, bool canOffer, bool reject)
    {
        var subscription = new BillingEndpoints.Subscription("clinic", null, 0, "America/Sao_Paulo",
            demo, null, null, null, CouponCode: code);
        Assert.Equal(canOffer, Checkout.CanOfferCheckout(subscription));
        Assert.Equal(reject, Checkout.RejectsAttempt(subscription, conversion));
        Assert.Equal(canOffer ? true : null, BillingEndpoints.View(subscription, TimeProvider.System, true, "synthetic", live: true).LiveCheckout);
    }

    [Theory]
    [InlineData("application/pdf", new byte[] { 37, 80, 68, 70, 45, 49, 46, 52 }, true)]
    [InlineData("image/png", new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }, true)]
    [InlineData("image/jpeg", new byte[] { 255, 216, 255, 0, 0, 0, 0, 0 }, true)]
    [InlineData("image/png", new byte[] { 37, 80, 68, 70, 45, 49, 46, 52 }, false)]
    [InlineData("text/html", new byte[] { 37, 80, 68, 70, 45, 49, 46, 52 }, false)]
    [InlineData("image/jpeg", new byte[] { 255 }, false)]
    public async Task UploadedDocumentMustMatchItsDeclaredFileType(string mediaType, byte[] bytes, bool valid)
    {
        using var stream = new MemoryStream(bytes);
        var file = new FormFile(stream, 0, stream.Length, "document", "synthetic")
        {
            Headers = new HeaderDictionary(),
            ContentType = mediaType,
        };
        if (valid)
        {
            await LineRegulatorySubmissions.ValidateFile(file, CancellationToken.None);
        }
        else
        {
            var error = await Assert.ThrowsAsync<ApiException>(() =>
                LineRegulatorySubmissions.ValidateFile(file, CancellationToken.None));
            Assert.Equal("invalid_regulatory_documents", error.Code);
        }
    }

    private sealed class ProductionEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Production";
        public string ApplicationName { get; set; } = "";
        public string ContentRootPath { get; set; } = "";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
