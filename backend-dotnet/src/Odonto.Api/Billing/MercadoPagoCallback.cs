using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;
using Dapper;
using Npgsql;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Billing;

internal static class MercadoPagoCallback
{
    internal const string Path = "/api/v1/webhooks/mercadopago";
    internal const string PaymentTopic = "subscription_authorized_payment";
    internal const string ContractTopic = "subscription_preapproval";

    internal static async Task<IResult> Receive(
        HttpContext http, IConfiguration configuration, TimeProvider clock, NpgsqlDataSource database)
    {
        var request = http.Request;
        var id = request.Query["data.id"].ToString();
        var now = clock.GetUtcNow();
        if (!IsValid(Checkout.ProviderSetting(configuration, "WebhookSecret"), request.Headers["x-signature"],
                request.Headers["x-request-id"], id, now))
        {
            throw ApiException.Forbidden();
        }

        var topic = request.Query["type"].ToString();
        if (topic is not (PaymentTopic or ContractTopic))
        {
            return TypedResults.NoContent();
        }

        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await db.ExecuteAsync(new CommandDefinition("""
            INSERT INTO odonto.checkout_provider_inbox (topic,resource_id,received_at,next_attempt_at)
            VALUES (@topic,@id,@now,@now)
            ON CONFLICT (topic,resource_id) DO UPDATE SET
                state='pending',attempts=0,result=NULL,reviewed_at=NULL,
                received_at=excluded.received_at,next_attempt_at=excluded.next_attempt_at
            WHERE odonto.checkout_provider_inbox.state<>'pending'
            """, new { id = id.ToLowerInvariant(), topic, now }, cancellationToken: http.RequestAborted));
        return TypedResults.NoContent();
    }

    internal static bool HasExpectedPaymentIdentity(TestPayment payment, string? seller) =>
        payment.LiveMode.HasValue && payment.Currency == "BRL" &&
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
            computed?.Length != 64)
        {
            return false;
        }
        var signedSeconds = sentAt >= 100_000_000_000 ? sentAt / 1000 : sentAt;
        if (signedSeconds < seconds - 600 || signedSeconds > seconds + 60)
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

    internal sealed record RecurringInvoice(
        [property: JsonPropertyName("preapproval_id")] string? PreapprovalId,
        [property: JsonPropertyName("debit_date")] DateTimeOffset? DebitDate, PaymentReference? Payment);
    internal sealed record PaymentReference(long Id);

    internal sealed record TestPayment(string Status, [property: JsonPropertyName("live_mode")] bool? LiveMode,
        [property: JsonPropertyName("collector_id")] long CollectorId,
        [property: JsonPropertyName("currency_id")] string Currency,
        [property: JsonPropertyName("transaction_amount")] decimal Amount,
        [property: JsonPropertyName("date_approved")] DateTimeOffset? ApprovedAt,
        [property: JsonPropertyName("transaction_amount_refunded")] decimal RefundedAmount = 0m,
        PaymentPayer? Payer = null);

    internal sealed record PaymentPayer(string? Email);
}
