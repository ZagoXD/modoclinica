using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Odonto.Api.Billing;
using Odonto.Api.Infrastructure;
using Odonto.Api.Messaging;
using Xunit;

namespace Odonto.Tests;

public sealed class CommercialFlowTests
{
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
}
