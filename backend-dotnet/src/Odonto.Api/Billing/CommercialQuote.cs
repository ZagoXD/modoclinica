using Odonto.Api.Infrastructure;

namespace Odonto.Api.Billing;

internal static class CommercialQuote
{
    internal const string SiteCode = "site";
    internal const int SiteMonthlyCents = 4900;

    internal static readonly CommercialAddon[] Addons =
    [
        new(SiteCode, "Site", SiteMonthlyCents, null, false) { CanCheckout = true },
        new("whatsapp_300", "WhatsApp 300", 5900, 300, false),
        new("whatsapp_800", "WhatsApp 800", 13900, 800, false),
        new("dedicated_number", "Número dedicado", null, null, true)
    ];

    internal static CommercialQuoteView Price(CommercialQuoteInput input)
    {
        var amount = CheckoutOffer.AmountCents(input.Plan, input.OfferVersion);
        var plan = BillingRules.For(input.Plan);
        var codes = input.Addons ?? [];
        if (codes.Length > Addons.Length || codes.Distinct(StringComparer.Ordinal).Count() != codes.Length)
        {
            throw ApiException.Invalid("invalid_quote_addons", "Selecione cada adicional uma única vez.");
        }

        var selected = Addons.Where(item => codes.Contains(item.Code, StringComparer.Ordinal)).ToArray();
        if (selected.Length != codes.Length)
        {
            throw ApiException.Invalid("invalid_quote_addons", "Selecione adicionais do catálogo.");
        }
        var whatsappTiers = selected.Count(item => item.WhatsAppAllowance.HasValue);
        if (whatsappTiers > 1 || (whatsappTiers == 0 && selected.Any(item => item.RequiresQuote)))
        {
            throw ApiException.Invalid("invalid_quote_whatsapp", "Escolha uma franquia WhatsApp para incluir uma linha.");
        }
        var pricedMonthly = amount + selected.Sum(item => item.MonthlyCents ?? 0);
        return new CommercialQuoteView(input.OfferVersion, plan.Code, amount, pricedMonthly,
            selected, selected.All(item => item.CanCheckout));
    }
}

internal sealed record CommercialAddon(string Code, string Name, int? MonthlyCents, int? WhatsAppAllowance, bool RequiresQuote)
{
    public bool CanCheckout { get; init; }
}
internal sealed record CommercialQuoteInput(string? Plan, int OfferVersion, string[]? Addons);
internal sealed record CommercialQuoteView(int OfferVersion, string Plan, int PlanMonthlyCents, int QuotedMonthlyCents,
    CommercialAddon[] Addons, bool CanStartTestCheckout);
