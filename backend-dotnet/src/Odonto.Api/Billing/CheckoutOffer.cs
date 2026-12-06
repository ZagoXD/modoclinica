using Odonto.Api.Infrastructure;

namespace Odonto.Api.Billing;

internal sealed record CheckoutOffers(int Version, Plan[] Plans, CommercialAddon[] Addons);

internal static class CheckoutOffer
{
    internal const int Version = 2;

    internal static CheckoutOffers Catalog() =>
        new(Version, [BillingRules.Solo, BillingRules.Clinic], CommercialQuote.Addons);

    internal static int AmountCents(string? plan, int version)
    {
        if (version != Version)
        {
            throw ApiException.Conflict("offer_changed", "A oferta mudou. Confira o valor e confirme novamente.");
        }

        return decimal.ToInt32(BillingRules.For(plan).MonthlyBrl * 100);
    }
}
