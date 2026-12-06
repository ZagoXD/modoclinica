using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;
using Npgsql;
using Odonto.Api.Infrastructure;
using Odonto.Api.Messaging;

namespace Odonto.Api.Billing;

internal static class MercadoPagoCallback
{
    internal const string Path = "/api/v1/webhooks/mercadopago";

    internal static async Task<IResult> Receive(
        HttpContext http, IConfiguration configuration, TimeProvider clock,
        MercadoPagoTest provider, NpgsqlDataSource database, MailOutbox mail)
    {
        var request = http.Request;
        var id = request.Query["data.id"].ToString();
        if (!IsValid(configuration["Billing:TestWebhookSecret"], request.Headers["x-signature"],
                request.Headers["x-request-id"], id, clock.GetUtcNow()))
        {
            throw ApiException.Forbidden();
        }

        if (request.Query["type"] != "subscription_authorized_payment")
        {
            return TypedResults.NoContent();
        }

        var notification = await provider.Get<RecurringInvoice>("authorized_payments/" + id, http.RequestAborted);
        if (notification?.Payment is null)
        {
            throw Waiting();
        }

        var payment = await provider.Get<TestPayment>(
            $"v1/payments/{notification.Payment.Id.ToString(CultureInfo.InvariantCulture)}", http.RequestAborted);
        if (payment is null)
        {
            throw Waiting();
        }

        if (!MatchesTestPayment(payment, configuration["Billing:TestSellerId"]))
        {
            throw ApiException.Forbidden();
        }

        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        var attempt = await Checkout.ByProviderId(db, notification.PreapprovalId);
        if (attempt is null)
        {
            throw Waiting();
        }

        if (payment.Status != "approved")
        {
            return TypedResults.NoContent();
        }

        if (payment.ApprovedAt is null || payment.Amount * 100 != attempt.AmountCents)
        {
            throw ApiException.Conflict("billing_payment_mismatch", "Pagamento de teste divergente do pedido.");
        }

        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var subscription = await BillingEndpoints.Get(db, attempt.ClinicId, tx, locked: true);
        if (subscription.IsDemonstration)
        {
            throw ApiException.Forbidden();
        }

        await Checkout.Approve(db, tx, attempt, "mp-test:" + notification.Payment.Id, payment.ApprovedAt.Value, configuration, mail);
        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.NoContent();
    }

    private static ApiException Waiting() => new(503, "payment_not_available", "Aguardando consulta do pagamento de teste.");

    internal static bool MatchesTestPayment(TestPayment payment, string? seller) =>
        payment.LiveMode == false && payment.Currency == "BRL" &&
        payment.CollectorId.ToString(CultureInfo.InvariantCulture) == seller;

    internal static bool IsValid(string? secret, string? signature, string? requestId, string id, DateTimeOffset now)
    {
        if (string.IsNullOrWhiteSpace(secret) || string.IsNullOrWhiteSpace(signature) ||
            string.IsNullOrWhiteSpace(requestId) || id.Length is < 1 or > 80 ||
            id.Any(character => !char.IsAsciiLetterOrDigit(character)) ||
            requestId.Length > 128 || requestId.Any(character => !(char.IsAsciiLetterOrDigit(character) || character == '-')))
        {
            return false;
        }

        string? timestamp = null;
        string? computed = null;
        foreach (var item in signature.Split(',', StringSplitOptions.TrimEntries))
        {
            if (item.StartsWith("ts=", StringComparison.Ordinal))
            {
                if (timestamp is not null)
                {
                    return false;
                }
                timestamp = item[3..];
            }
            else if (item.StartsWith("v1=", StringComparison.Ordinal))
            {
                if (computed is not null)
                {
                    return false;
                }
                computed = item[3..];
            }
        }

        var seconds = now.ToUnixTimeSeconds();
        if (!long.TryParse(timestamp, NumberStyles.None, CultureInfo.InvariantCulture, out var sentAt) ||
            sentAt < seconds - 600 || sentAt > seconds + 60 || computed?.Length != 64)
        {
            return false;
        }

        Span<byte> supplied = stackalloc byte[32];
        if (Convert.FromHexString(computed, supplied, out _, out _) != System.Buffers.OperationStatus.Done)
        {
            return false;
        }

        var manifest = $"id:{id.ToLowerInvariant()};request-id:{requestId};ts:{timestamp};";
        var expected = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(manifest));
        return CryptographicOperations.FixedTimeEquals(expected, supplied);
    }

    private sealed record RecurringInvoice([property: JsonPropertyName("preapproval_id")] string PreapprovalId, PaymentReference? Payment);
    private sealed record PaymentReference(long Id);

    internal sealed record TestPayment(string Status, [property: JsonPropertyName("live_mode")] bool? LiveMode,
        [property: JsonPropertyName("collector_id")] long CollectorId,
        [property: JsonPropertyName("currency_id")] string Currency,
        [property: JsonPropertyName("transaction_amount")] decimal Amount,
        [property: JsonPropertyName("date_approved")] DateTimeOffset? ApprovedAt);
}
