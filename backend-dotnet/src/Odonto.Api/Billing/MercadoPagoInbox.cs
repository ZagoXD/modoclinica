using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Dapper;
using Npgsql;
using Odonto.Api.Infrastructure;
using Odonto.Api.Messaging;

namespace Odonto.Api.Billing;

internal sealed class MercadoPagoInbox(
    NpgsqlDataSource database, MercadoPagoTest provider, IConfiguration configuration, MailOutbox mail,
    TimeProvider clock, ILogger<MercadoPagoInbox> logger) : BackgroundService
{
    private readonly CheckoutCancellationWorker cancellations = new(database, provider, clock);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            while (true)
            {
                await Task.Delay(TimeSpan.FromSeconds(1), clock, stoppingToken);
                try
                {
                    await ProcessNext(stoppingToken);
                    await cancellations.ProcessNext(stoppingToken);
                    await RecoverCheckout(stoppingToken);
                    await DiscoverInvoices(stoppingToken);
                }
                catch (Exception error) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning("Checkout inbox temporarily unavailable: {ErrorType}", error.GetType().Name);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    private async Task RecoverCheckout(CancellationToken token)
    {
        var now = clock.GetUtcNow();
        await using var db = await database.OpenConnectionAsync(token);
        var checkout = await db.QuerySingleOrDefaultAsync<UncertainCheckout>(new CommandDefinition("""
            WITH due AS (
                SELECT id FROM odonto.checkout_attempts WHERE provider_id IS NULL
                  AND state IN ('creating','review') AND reconcile_after<=@now
                ORDER BY reconcile_after,id LIMIT 1 FOR UPDATE SKIP LOCKED
            )
            UPDATE odonto.checkout_attempts a SET reconcile_after=@next
            FROM due WHERE a.id=due.id RETURNING a.id,a.payer_email AS "PayerEmail",a.card_form AS "CardForm"
            """, new { now, next = now.AddMinutes(5) }, cancellationToken: token));
        if (checkout is null)
        {
            return;
        }

        var search = await provider.Get<CheckoutSearch>(
            "preapproval/search?payer_email=" + WebUtility.UrlEncode(checkout.PayerEmail), token);
        if (search?.Results is not { } contracts)
        {
            return;
        }
        var candidates = contracts.Where(contract =>
            Guid.TryParse(contract.ExternalReference, out var reference) && reference == checkout.Id &&
            contract.CollectorId.ToString(CultureInfo.InvariantCulture) == Checkout.ProviderSetting(configuration, "SellerId"))
            .Take(2).ToArray();
        if (candidates.Length != 1 || string.IsNullOrWhiteSpace(candidates[0].Id) ||
            candidates[0].Status is not ("pending" or "authorized") ||
            (checkout.CardForm ? candidates[0].Status != "authorized" : !MercadoPagoTest.IsHostedCheckout(candidates[0].InitPoint)))
        {
            return;
        }
        var recovered = candidates[0];
        await db.ExecuteAsync(new CommandDefinition("""
            UPDATE odonto.checkout_attempts SET state='pending',provider_id=@providerId,checkout_url=@InitPoint,
                reconcile_after=@now
            WHERE id=@Id AND provider_id IS NULL AND state IN ('creating','review')
              AND NOT EXISTS (SELECT 1 FROM odonto.checkout_attempts WHERE provider_id=@providerId)
            """, new { checkout.Id, providerId = recovered.Id, InitPoint = checkout.CardForm ? null : recovered.InitPoint, now }, cancellationToken: token));
    }

    private async Task DiscoverInvoices(CancellationToken token)
    {
        var now = clock.GetUtcNow();
        await using var db = await database.OpenConnectionAsync(token);
        var providerId = await db.QuerySingleOrDefaultAsync<string>(new CommandDefinition("""
            WITH due AS (
                SELECT id FROM odonto.checkout_attempts WHERE provider_id IS NOT NULL
                  AND state IN ('pending','approved') AND reconcile_after<=@now
                ORDER BY reconcile_after,id LIMIT 1 FOR UPDATE SKIP LOCKED
            )
            UPDATE odonto.checkout_attempts a SET reconcile_after=@next
            FROM due WHERE a.id=due.id RETURNING a.provider_id
            """, new { now, next = now.AddMinutes(5) }, cancellationToken: token));
        if (providerId is null)
        {
            return;
        }

        var invoices = await provider.Get<InvoiceSearch>(
            "authorized_payments/search?preapproval_id=" + WebUtility.UrlEncode(providerId), token);
        if (invoices?.Results is not { Length: > 0 } items)
        {
            return;
        }

        var ids = items.Where(item => item.Id > 0 && item.PreapprovalId == providerId)
            .Select(item => item.Id.ToString(CultureInfo.InvariantCulture)).Distinct().ToArray();
        await db.ExecuteAsync(new CommandDefinition("""
            INSERT INTO odonto.checkout_provider_inbox (resource_id,received_at,next_attempt_at)
            SELECT resource,@now,@now FROM unnest(@ids::text[]) AS resource
            ON CONFLICT DO NOTHING
            """, new { ids, now }, cancellationToken: token));
    }

    private async Task ProcessNext(CancellationToken token)
    {
        var now = clock.GetUtcNow();
        await using var db = await database.OpenConnectionAsync(token);
        await using var tx = await db.BeginTransactionAsync(token);
        var item = await db.QuerySingleOrDefaultAsync<InboxItem>(new CommandDefinition("""
            SELECT topic,resource_id AS "ResourceId",attempts FROM odonto.checkout_provider_inbox
            WHERE state='pending' AND next_attempt_at<=@now
            ORDER BY next_attempt_at,topic,resource_id LIMIT 1 FOR UPDATE SKIP LOCKED
            """, new { now }, tx, cancellationToken: token));
        if (item is null)
        {
            return;
        }

        Result result;
        try
        {
            result = item.Topic == MercadoPagoCallback.ContractTopic
                ? await ReconcileContract(db, tx, item.ResourceId, token)
                : await Reconcile(db, tx, item.ResourceId, token);
        }
        catch (Exception error) when (!token.IsCancellationRequested &&
            error is HttpRequestException or OperationCanceledException or JsonException or ApiException)
        {
            result = new("pending", "provider_unavailable");
        }

        var attempts = item.Attempts + 1;
        if (attempts >= 12 && result.State == "pending")
        {
            result = new("review", result.Reason);
        }
        var checkedAt = clock.GetUtcNow();
        await db.ExecuteAsync(new CommandDefinition("""
            UPDATE odonto.checkout_provider_inbox SET state=@State,attempts=@attempts,result=@Reason,
              next_attempt_at=@next,reviewed_at=CASE WHEN @State='pending' THEN NULL ELSE @checkedAt END
            WHERE topic=@Topic AND resource_id=@ResourceId
            """, new
        {
            item.ResourceId,
            item.Topic,
            result.State,
            result.Reason,
            attempts,
            next = checkedAt.AddSeconds(Math.Min(300, 2 * (1 << Math.Min(8, item.Attempts)))),
            checkedAt
        }, tx, cancellationToken: token));
        await tx.CommitAsync(token);
    }

    private async Task<Result> ReconcileContract(NpgsqlConnection db, NpgsqlTransaction tx, string id, CancellationToken token)
    {
        var contract = await provider.Get<ProviderContract>("preapproval/" + id, token);
        if (contract is null)
        {
            return new("pending", "checkout_unavailable");
        }
        if (contract.Id != id || contract.CollectorId.ToString(CultureInfo.InvariantCulture) != Checkout.ProviderSetting(configuration, "SellerId"))
        {
            return new("review", "checkout_reference_mismatch");
        }
        if (contract.Status is not ("cancelled" or "canceled"))
        {
            return new("applied", "checkout_observed");
        }

        var attempt = await Checkout.ByProviderId(db, tx, id);
        if (attempt is null && Guid.TryParse(contract.ExternalReference, out var reference))
        {
            attempt = await Checkout.ByReference(db, tx, reference);
        }
        if (attempt is null)
        {
            return new("pending", "checkout_unavailable");
        }
        await BillingEndpoints.Get(db, attempt.ClinicId, tx, locked: true);
        var updated = await db.ExecuteAsync(new CommandDefinition("""
            UPDATE odonto.checkout_attempts SET state='cancelled',provider_id=@providerId
            WHERE id=@Id AND (provider_id IS NULL OR provider_id=@providerId)
            """, new { attempt.Id, providerId = id }, tx, cancellationToken: token));
        return updated == 1 ? new("applied", "checkout_cancelled") : new("review", "checkout_reference_mismatch");
    }

    private async Task<Result> Reconcile(NpgsqlConnection db, NpgsqlTransaction tx, string id, CancellationToken token)
    {
        var invoice = await provider.Get<MercadoPagoCallback.RecurringInvoice>("authorized_payments/" + id, token);
        if (invoice?.Payment is not { Id: > 0 } paymentRef || string.IsNullOrWhiteSpace(invoice.PreapprovalId))
        {
            return new("pending", "invoice_unavailable");
        }
        var reference = paymentRef.Id.ToString(CultureInfo.InvariantCulture);
        var payment = await provider.Get<MercadoPagoCallback.TestPayment>("v1/payments/" + reference, token);
        if (payment is null)
        {
            return new("pending", "payment_unavailable");
        }
        var seller = Checkout.ProviderSetting(configuration, "SellerId");
        var live = Checkout.LiveConfigured(configuration);
        if (!PaymentEnvironmentMatches(payment, seller, live))
        {
            return new("review", "payment_identity_mismatch");
        }
        if (payment.Status is "refunded" or "charged_back" || payment.RefundedAmount > 0)
        {
            return new("review", "payment_reversal");
        }

        var attempt = await Checkout.ByProviderId(db, tx, invoice.PreapprovalId);
        if (attempt is null)
        {
            var providerContract = await provider.Get<ProviderContract>(
                "preapproval/" + Uri.EscapeDataString(invoice.PreapprovalId), token);
            if (providerContract is null)
            {
                return new("pending", "checkout_unavailable");
            }
            if (providerContract.Id != invoice.PreapprovalId ||
                providerContract.CollectorId != payment.CollectorId ||
                !Guid.TryParse(providerContract.ExternalReference, out var idReference))
            {
                return new("review", "checkout_reference_mismatch");
            }
            if (providerContract.Status is "cancelled" or "canceled")
            {
                return new("review", "checkout_cancelled");
            }
            attempt = await Checkout.ByReference(db, tx, idReference);
            if (attempt is null)
            {
                return new("review", "unknown_checkout");
            }
        }
        // Hosted subscriptions can carry live_mode=true even for a Mercado Pago test seller.
        if (NeedsLegacyBuyerProof(payment, live))
        {
            if (!attempt.PayerEmail.EndsWith("@testuser.com", StringComparison.Ordinal) ||
                !string.Equals(payment.Payer?.Email, attempt.PayerEmail, StringComparison.OrdinalIgnoreCase))
            {
                return new("review", "payment_identity_mismatch");
            }
            await provider.RequireTestSeller(token);
        }
        if (payment.Status != "approved")
        {
            return new("pending", "payment_not_approved");
        }
        var processedAt = clock.GetUtcNow();
        if (payment.ApprovedAt is not { } approvedAt ||
            invoice.DebitDate is not { } debitAt || approvedAt > processedAt.AddMinutes(5))
        {
            return new("review", "payment_amount_or_date_mismatch");
        }
        var scheduledDebit = BillingCalendar.LocalDate(debitAt);
        if (scheduledDebit > BillingCalendar.LocalDate(processedAt))
        {
            return new("pending", "billing_cycle_in_future");
        }

        var subscription = await BillingEndpoints.Get(db, attempt.ClinicId, tx, locked: true);
        if (Checkout.RejectsAttempt(subscription, attempt.CouponConversion))
        {
            return new("review", "demonstration_billing_disabled");
        }
        var upgrade = await PlanUpgrades.Find(db, tx, attempt.Id);
        if (!AmountMatches(payment.Amount, attempt.AmountCents, upgrade))
        {
            return new("review", "payment_amount_or_date_mismatch");
        }
        var linked = await db.ExecuteAsync(new CommandDefinition("""
            UPDATE odonto.checkout_attempts SET provider_id=@PreapprovalId
            WHERE id=@Id AND state<>'cancelled' AND (provider_id IS NULL OR provider_id=@PreapprovalId)
            """, new { attempt.Id, invoice.PreapprovalId }, tx, cancellationToken: token));
        if (linked == 0)
        {
            return new("review", "checkout_reference_mismatch");
        }
        var paymentKey = PaymentKey(reference, live);
        if (upgrade is not null && payment.Amount * 100 != attempt.AmountCents)
        {
            var period = new DateOnly(scheduledDebit.Year, scheduledDebit.Month, 1);
            var paid = await db.QuerySingleAsync<bool>("""
                SELECT EXISTS(SELECT 1 FROM odonto.checkout_test_payments
                    WHERE reference=@reference OR (checkout_id=@Id AND competence=CAST(@period AS date)))
                """, new { reference = paymentKey, attempt.Id, period = period.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) }, tx);
            if (paid)
            {
                return new("review", "upgrade_duplicate_billing_cycle");
            }
            attempt = await PlanUpgrades.ApplyPayment(db, tx, attempt, upgrade, processedAt);
        }
        await Checkout.Approve(db, tx, attempt, paymentKey, approvedAt,
            processedAt, scheduledDebit, configuration, mail);
        return new("applied", "payment_reconciled");
    }

    private sealed record InboxItem(string Topic, string ResourceId, int Attempts);

    internal static bool PaymentEnvironmentMatches(MercadoPagoCallback.TestPayment payment, string? seller, bool live) =>
        MercadoPagoCallback.HasExpectedPaymentIdentity(payment, seller) && (!live || payment.LiveMode == true);

    internal static bool AmountMatches(decimal paid, int current, PlanUpgradeView? upgrade) =>
        paid * 100 == current || (upgrade is not null && upgrade.State != "applied" && paid * 100 == upgrade.AmountCents);

    internal static string PaymentKey(string reference, bool live) => (live ? "mp-live:" : "mp-test:") + reference;

    internal static bool NeedsLegacyBuyerProof(MercadoPagoCallback.TestPayment payment, bool live) =>
        !live && payment.LiveMode == true;

    private sealed record Result(string State, string Reason);
    private sealed record UncertainCheckout(Guid Id, string PayerEmail, bool CardForm);
    private sealed record CheckoutSearch(ProviderContract[]? Results);
    private sealed record InvoiceSearch(InvoiceSummary[]? Results);
    private sealed record InvoiceSummary(long Id, [property: JsonPropertyName("preapproval_id")] string? PreapprovalId);
    private sealed record ProviderContract(string Id,
        [property: JsonPropertyName("external_reference")] string? ExternalReference,
        [property: JsonPropertyName("collector_id")] long CollectorId, string? Status,
        [property: JsonPropertyName("init_point")] string? InitPoint);
}
