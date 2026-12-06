using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Configuration;
using Odonto.Api.Billing;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class CheckoutTests
{
    [Theory]
    [InlineData("test", "fixture-public-key", "fixture-public-key")]
    [InlineData("test", "", null)]
    [InlineData("test", null, null)]
    [InlineData("simulator", "fixture-public-key", null)]
    [InlineData("disabled", "fixture-public-key", null)]
    public void CardFormKeyIsOnlyReturnedWhenConfiguredForDevTest(
        string mode, string? configured, string? expected)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Billing:TestPublicKey"] = configured })
            .Build();
        Assert.Equal(expected, Checkout.CardPublicKey(mode, configuration));
    }

    [Theory]
    [InlineData("solo", null, 7900, true)]
    [InlineData("solo", "site", 12800, true)]
    [InlineData("clinic", "site", 19800, true)]
    [InlineData("solo", "site,whatsapp_300", 18700, false)]
    [InlineData("clinic", "whatsapp_800,dedicated_number", 28800, false)]
    public void QuotesUseCatalogPricesAndKeepUnquotedNumbersOutsideTheTotal(
        string plan, string? addons, int amount, bool canStart)
    {
        var quote = CommercialQuote.Price(new(plan, CheckoutOffer.Version, addons?.Split(',')));
        Assert.Equal(amount, quote.QuotedMonthlyCents);
        Assert.Equal(canStart, quote.CanStartTestCheckout);
        Assert.All(quote.Addons.Where(item => item.RequiresQuote), item => Assert.Null(item.MonthlyCents));
    }

    [Theory]
    [InlineData("site,site", "invalid_quote_addons")]
    [InlineData("site,test", "invalid_quote_addons")]
    [InlineData("site,a,b,c,d", "invalid_quote_addons")]
    [InlineData("whatsapp_300,whatsapp_800", "invalid_quote_whatsapp")]
    [InlineData("dedicated_number", "invalid_quote_whatsapp")]
    public void QuoteRejectsUnknownOrIncompatibleAddons(string addons, string expected)
    {
        var error = Assert.Throws<ApiException>(() =>
            CommercialQuote.Price(new("solo", CheckoutOffer.Version, addons.Split(','))));
        Assert.Equal(expected, error.Code);
    }

    [Theory]
    [InlineData("solo", 7900)]
    [InlineData("clinic", 14900)]
    public void CatalogAndAmountUseTheSameServerPrice(string plan, int expected)
    {
        var offers = CheckoutOffer.Catalog();
        Assert.Equal(expected, Assert.Single(offers.Plans, x => x.Code == plan).MonthlyBrl * 100);
        Assert.Equal(expected, CheckoutOffer.AmountCents(plan, offers.Version));
        Assert.Equal("offer_changed", Assert.Throws<ApiException>(() => CheckoutOffer.AmountCents(plan, 0)).Code);
    }

    [Theory]
    [InlineData("https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=x", true)]
    [InlineData("https://mercadopago.com.br/checkout", true)]
    [InlineData("https://sandbox.mercadopago.com.br/checkout", true)]
    [InlineData("https://mercadopago.com.br.example.test/", false)]
    [InlineData("https://member@mercadopago.com.br/", false)]
    [InlineData("http://mercadopago.com.br/", false)]
    [InlineData("https://mercadopago.com.br:8080/", false)]
    [InlineData("/relative", false)]
    [InlineData(null, false)]
    public void HostedCheckoutUsesTheProvidersHttpsOrigin(string? url, bool valid)
    {
        Assert.Equal(valid, MercadoPagoTest.IsHostedCheckout(url));
    }

    [Theory]
    [InlineData("Development", null, "", "simulator")]
    [InlineData("Development", "simulator", "", "simulator")]
    [InlineData("Production", "test", "https://dev.modoclinica.com", "test")]
    [InlineData("Production", "test", "https://modoclinica.com", "disabled")]
    [InlineData("Production", null, "https://dev.modoclinica.com", "disabled")]
    public void LocalSimulationAndDevTestAreExplicitlySeparated(string environment, string? mode, string origin, string expected)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration["Billing:CheckoutMode"] = mode;
        builder.Configuration["App:PublicOrigin"] = origin;
        Assert.Equal(expected, Checkout.Mode(builder.Environment, builder.Configuration));
    }

    [Theory]
    [InlineData("Development", false, "api.mercadopago.com")]
    [InlineData("Development", true, "provider-fixture")]
    [InlineData("Production", true, "api.mercadopago.com")]
    public void ProviderFixtureAddressIsLocalDevelopmentOnly(string environment, bool fixture, string host)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration["Billing:UseLocalProviderFixture"] = fixture.ToString();
        Assert.Equal(host, Program.MercadoPagoOrigin(builder.Environment, builder.Configuration).Host);
    }

    [Fact]
    public void DemonstrationOnlyAllowsTheConfiguredClinic()
    {
        var clinic = Guid.NewGuid();
        var builder = WebApplication.CreateSlimBuilder();
        builder.Configuration["App:DemoClinicId"] = null;
        Assert.False(Demonstration.IsConfiguredClinic(builder.Configuration, clinic));

        builder.Configuration["App:DemoClinicId"] = clinic.ToString();
        Assert.False(Demonstration.IsConfiguredClinic(builder.Configuration, Guid.NewGuid()));
        Assert.True(Demonstration.IsConfiguredClinic(builder.Configuration, clinic));
    }

    [Theory]
    [InlineData(0, true)]
    [InlineData(-601, false)]
    [InlineData(61, false)]
    public void ValidationAuthenticatesAndBindsTheNotification(int seconds, bool expected)
    {
        var now = DateTimeOffset.Parse("2026-12-06T12:00:00Z", CultureInfo.InvariantCulture);
        var stamp = now.AddSeconds(seconds).ToUnixTimeSeconds();
        var manifest = $"id:abc;request-id:req-test;ts:{stamp};";
        var signature = Convert.ToHexString(HMACSHA256.HashData("fixture"u8, Encoding.UTF8.GetBytes(manifest)));
        var header = $"ts={stamp},v1={signature}";
        bool Accept(string? secret, string? value, string? requestId = "req-test", string resource = "ABC") =>
            MercadoPagoCallback.IsValid(secret, value, requestId, resource, now);
        Assert.Equal(expected, Accept("fixture", header));
        Assert.False(Accept("different", header));
        Assert.False(Accept(null, header));
        Assert.False(Accept("fixture", null));
        Assert.False(Accept("fixture", header, null));
        Assert.False(Accept("fixture", header, "req-test", "ABC/DEF"));
        Assert.False(Accept("fixture", header, "req-test", ""));
        Assert.False(Accept("fixture", header, "req-test", new string('a', 81)));
        Assert.False(Accept("fixture", header, "req;test"));
        Assert.False(Accept("fixture", header, new string('a', 129)));
        Assert.False(Accept("fixture", header + $",ts={stamp}"));
        Assert.False(Accept("fixture", header + $",v1={signature}"));
        Assert.False(Accept("fixture", $"ts={stamp}"));
        Assert.False(Accept("fixture", $"ts={stamp},v1={new string('g', 64)}"));
        Assert.False(Accept("fixture", $"ts={stamp},v1=00"));
        Assert.False(Accept("fixture", $"junk,ts=nan,v1={signature}"));
    }

    [Fact]
    public void SignaturePreservesProviderTimestampInMilliseconds()
    {
        var now = DateTimeOffset.Parse("2026-12-06T12:00:00.125Z", CultureInfo.InvariantCulture);
        var stamp = now.ToUnixTimeMilliseconds();
        var manifest = $"id:abc;request-id:req-test;ts:{stamp};";
        var signature = Convert.ToHexString(HMACSHA256.HashData("fixture"u8, Encoding.UTF8.GetBytes(manifest)));

        Assert.True(MercadoPagoCallback.IsValid("fixture", $"ts={stamp},v1={signature}", "req-test", "ABC", now));
        Assert.False(MercadoPagoCallback.IsValid("fixture", $"ts={stamp},v1={signature}", "req-test", "ABC", now.AddMinutes(11)));
    }

    [Theory]
    [InlineData(false, "BRL", 71, "71", true)]
    [InlineData(true, "BRL", 71, "71", true)]
    [InlineData(null, "BRL", 71, "71", false)]
    [InlineData(false, "USD", 71, "71", false)]
    [InlineData(false, "BRL", 72, "71", false)]
    public void TestPaymentRequiresSellerCurrencyAndAKnownProviderMode(bool? live, string currency, long collector,
        string expectedSeller, bool accepted)
    {
        var payment = new MercadoPagoCallback.TestPayment("approved", live, collector, currency, 79, null);
        Assert.Equal(accepted, MercadoPagoCallback.HasExpectedPaymentIdentity(payment, expectedSeller));
    }
}
