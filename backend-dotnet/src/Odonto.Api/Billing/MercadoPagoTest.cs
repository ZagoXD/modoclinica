using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json.Serialization;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Billing;

internal sealed class MercadoPagoTest(HttpClient client, IConfiguration configuration)
{
    internal async Task<ProviderCheckout?> Create(
        CheckoutRecord attempt, Uri origin, CancellationToken cancellationToken, string? cardToken = null)
    {
        await RequireTestSeller(cancellationToken);

        using var request = Request(HttpMethod.Post, "preapproval");
        var payload = new Dictionary<string, object>
        {
            ["reason"] = Checkout.LiveConfigured(configuration) ? "Modo Clínica · assinatura" : "Modo Clínica · assinatura de teste",
            ["external_reference"] = attempt.Id,
            ["payer_email"] = attempt.PayerEmail,
            ["back_url"] = new Uri(origin, "/painel").AbsoluteUri,
            ["status"] = cardToken is null ? "pending" : "authorized",
            ["auto_recurring"] = new
            {
                frequency = 1,
                frequency_type = "months",
                transaction_amount = attempt.AmountCents / 100m,
                currency_id = "BRL"
            }
        };
        if (cardToken is not null)
        {
            payload["card_token_id"] = cardToken;
        }
        request.Content = JsonContent.Create(payload);
        using var response = await client.SendAsync(request, cancellationToken);
        if (cardToken is not null && response.StatusCode == HttpStatusCode.BadRequest)
        {
            return new ProviderCheckout(null, null, Rejected: true);
        }
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        var result = await response.Content.ReadFromJsonAsync<ProviderCheckout>(cancellationToken);
        if (result is null || string.IsNullOrWhiteSpace(result.Id))
        {
            return null;
        }
        return cardToken is not null
            ? result with { InitPoint = null }
            : IsHostedCheckout(result.InitPoint) ? result : null;
    }

    internal async Task<ProviderCancellation> Cancel(
        Guid checkoutId, string providerId, CancellationToken cancellationToken)
    {
        var sellerId = await RequireTestSeller(cancellationToken);
        var path = "preapproval/" + Uri.EscapeDataString(providerId);
        var existing = await Get<ProviderSubscription>(path, cancellationToken);
        var current = CancellationStatus(existing, checkoutId, providerId, sellerId);
        if (current != ProviderCancellation.Eligible)
        {
            return current;
        }

        using var request = Request(HttpMethod.Put, path);
        request.Content = JsonContent.Create(new { status = "cancelled" });
        using var response = await client.SendAsync(request, cancellationToken);
        var updated = response.IsSuccessStatusCode
            ? await response.Content.ReadFromJsonAsync<ProviderSubscription>(cancellationToken)
            : null;
        return CancellationStatus(updated, checkoutId, providerId, sellerId);
    }

    internal async Task<bool> ApplyUpgrade(CheckoutRecord checkout, int amount, CancellationToken token)
    {
        var seller = await RequireTestSeller(token);
        var providerId = checkout.ProviderId!;
        var path = "preapproval/" + Uri.EscapeDataString(providerId);
        var current = await Get<ProviderSubscription>(path, token);
        if (!MatchesContract(current, checkout, seller))
        {
            return false;
        }
        var recurring = current!.Recurring;
        if (recurring?.Currency != "BRL")
        {
            return false;
        }
        if (recurring.Amount * 100 == amount)
        {
            return true;
        }
        if (recurring.Amount * 100 != checkout.AmountCents)
        {
            return false;
        }
        using var request = Request(HttpMethod.Put, path);
        request.Content = JsonContent.Create(new
        {
            auto_recurring = new { transaction_amount = amount / 100m, currency_id = "BRL" }
        });
        using var response = await client.SendAsync(request, token);
        if (!response.IsSuccessStatusCode)
        {
            return false;
        }
        var changed = await response.Content.ReadFromJsonAsync<ProviderSubscription>(token);
        return MatchesContract(changed, checkout, seller) &&
            changed!.Recurring?.Currency == "BRL" && changed.Recurring.Amount * 100 == amount;
    }

    private static bool MatchesContract(ProviderSubscription? contract, CheckoutRecord checkout, long seller) =>
        contract is { Status: "authorized" } && contract.Id == checkout.ProviderId && contract.CollectorId == seller &&
        Guid.TryParse(contract.ExternalReference, out var id) && id == checkout.Id;

    private static ProviderCancellation CancellationStatus(
        ProviderSubscription? subscription, Guid checkoutId, string providerId, long sellerId)
    {
        if (subscription is null || string.IsNullOrWhiteSpace(subscription.Id) ||
            string.IsNullOrWhiteSpace(subscription.ExternalReference) || subscription.CollectorId <= 0)
        {
            return ProviderCancellation.Pending;
        }
        if (subscription.Id != providerId || subscription.CollectorId != sellerId ||
            !Guid.TryParse(subscription.ExternalReference, out var reference) || reference != checkoutId)
        {
            return ProviderCancellation.Review;
        }
        return subscription.Status switch
        {
            "canceled" or "cancelled" => ProviderCancellation.Confirmed,
            "pending" or "paused" or "authorized" => ProviderCancellation.Eligible,
            _ => ProviderCancellation.Pending
        };
    }

    internal async Task<long> RequireTestSeller(CancellationToken cancellationToken)
    {
        var seller = Checkout.ProviderSetting(configuration, "SellerId");
        if (string.IsNullOrWhiteSpace(seller))
        {
            throw MissingTestIdentity();
        }

        var identity = await Get<TestIdentity>("users/me", cancellationToken);
        if (identity is null || identity.Id.ToString(CultureInfo.InvariantCulture) !=
            seller || (identity.Tags?.Contains("test_user") == true) == Checkout.LiveConfigured(configuration))
        {
            throw MissingTestIdentity();
        }
        return identity.Id;
    }

    private static ApiException MissingTestIdentity() =>
        new(503, "checkout_test_identity", "Configure uma conta brasileira de teste para o checkout.");

    internal async Task<T?> Get<T>(string path, CancellationToken cancellationToken)
    {
        using var request = Request(HttpMethod.Get, path);
        using var response = await client.SendAsync(request, cancellationToken);
        return response.IsSuccessStatusCode
            ? await response.Content.ReadFromJsonAsync<T>(cancellationToken)
            : default;
    }

    internal static bool IsHostedCheckout(string? value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri) &&
        uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort && uri.UserInfo.Length == 0 &&
        uri.IdnHost is "www.mercadopago.com.br" or "mercadopago.com.br" or "sandbox.mercadopago.com.br";

    private HttpRequestMessage Request(HttpMethod method, string path)
    {
        var token = Checkout.ProviderSetting(configuration, "AccessToken");
        if (string.IsNullOrWhiteSpace(token))
        {
            throw new ApiException(503, "checkout_unavailable", "O checkout de teste ainda não está configurado.");
        }

        var request = new HttpRequestMessage(method, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return request;
    }

    private sealed record TestIdentity(long Id, string[]? Tags);
    private sealed record ProviderSubscription(string? Id,
        [property: JsonPropertyName("external_reference")] string? ExternalReference,
        [property: JsonPropertyName("collector_id")] long CollectorId, string? Status,
        [property: JsonPropertyName("auto_recurring")] RecurringAmount? Recurring = null);

    private sealed record RecurringAmount(
        [property: JsonPropertyName("transaction_amount")] decimal Amount,
        [property: JsonPropertyName("currency_id")] string? Currency);
}

internal sealed record ProviderCheckout(string? Id, [property: JsonPropertyName("init_point")] string? InitPoint,
    [property: JsonIgnore] bool Rejected = false);
internal enum ProviderCancellation { Pending, Eligible, Confirmed, Review }
