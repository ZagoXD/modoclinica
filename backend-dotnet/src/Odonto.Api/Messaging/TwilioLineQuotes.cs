using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Odonto.Api.Billing;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Messaging;

internal static class TwilioLineQuotes
{
    internal static void Map(RouteGroupBuilder api) =>
        api.MapGet("/clinic/whatsapp/production-lines/quote", Quote).Produces<TwilioLineQuote>();

    private static Task<TwilioLineQuote> Quote(string? area, HttpContext http, ClinicData data,
        IConfiguration configuration, IHttpClientFactory clients, TimeProvider clock) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            if (!Demonstration.IsConfiguredClinic(configuration, clinic) || !WhatsAppDispatch.LiveEnabled(configuration))
            {
                throw ApiException.NotFound();
            }
            var subscription = await BillingEndpoints.Get(db, clinic);
            if (!BillingEndpoints.State(subscription, clock).CanOperate)
            {
                throw ApiException.Conflict("subscription_suspended", "A clínica está em modo de leitura.");
            }

            return await Lookup(area, configuration, clients, http.RequestAborted);
        });

    internal static async Task<TwilioLineQuote> Lookup(string? area, IConfiguration configuration,
        IHttpClientFactory clients, CancellationToken cancellation)
    {
        if (area?.Length != 2 || area[0] == '0' || area.Any(value => !char.IsAsciiDigit(value)))
        {
            throw ApiException.Invalid("invalid_area_code", "Informe um DDD com dois algarismos.");
        }
        var account = configuration["WhatsApp:AccountSid"];
        var token = configuration["WhatsApp:AuthToken"];
        if (account is not { Length: 34 } || !account.StartsWith("AC", StringComparison.Ordinal) ||
            !account.AsSpan(2).ToArray().All(char.IsAsciiHexDigit) || string.IsNullOrWhiteSpace(token))
        {
            throw Unavailable();
        }
        using var client = clients.CreateClient("twilio");
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes($"{account}:{token}")));
        var prefix = "+55" + area;
        using var stock = await Read(client,
            $"/2010-04-01/Accounts/{account}/AvailablePhoneNumbers/BR/Local.json?Contains={Uri.EscapeDataString(prefix + "*")}&VoiceEnabled=true&PageSize=10",
            cancellation);
        var number = stock.RootElement.GetProperty("available_phone_numbers").EnumerateArray()
            .Select(item => item.GetProperty("phone_number").GetString())
            .FirstOrDefault(value => value is { Length: 13 } && value.StartsWith(prefix, StringComparison.Ordinal) &&
                value.Skip(1).All(char.IsAsciiDigit))
            ?? throw ApiException.Conflict("line_stock_unavailable", "A Twilio está sem linhas locais para este DDD.");
        const string pricePath = "/v1/PhoneNumbers/Countries/BR";
        var pricing = client.BaseAddress!.Host == "api.twilio.com" ? $"https://pricing.twilio.com{pricePath}" : pricePath;
        using var prices = await Read(client, pricing, cancellation);
        var price = prices.RootElement.GetProperty("phone_number_prices").EnumerateArray()
            .FirstOrDefault(item => item.GetProperty("number_type").GetString() == "local");
        if (price.ValueKind == JsonValueKind.Undefined ||
            !decimal.TryParse(price.GetProperty("current_price").GetString(),
                System.Globalization.CultureInfo.InvariantCulture, out var monthly))
        {
            throw Unavailable();
        }

        if (prices.RootElement.GetProperty("price_unit").GetString() != "USD" || monthly is < 0.01m or > 1000 ||
            decimal.Round(monthly, 2) != monthly)
        {
            throw Unavailable();
        }
        return new TwilioLineQuote(number, monthly, "USD");
    }

    private static async Task<JsonDocument> Read(HttpClient client, string url, CancellationToken cancellation)
    {
        try
        {
            using var response = await client.GetAsync(url, cancellation);
            if (!response.IsSuccessStatusCode)
            {
                throw Unavailable();
            }

            return await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellation),
                cancellationToken: cancellation);
        }
        catch (Exception error) when (error is HttpRequestException or JsonException ||
            (error is OperationCanceledException && !cancellation.IsCancellationRequested))
        {
            throw Unavailable();
        }
    }

    private static ApiException Unavailable() =>
        new(503, "line_provider_unavailable", "A cotação da Twilio está indisponível. Tente novamente.");
}

internal sealed record TwilioLineQuote(string Number, decimal Monthly, string Currency);
