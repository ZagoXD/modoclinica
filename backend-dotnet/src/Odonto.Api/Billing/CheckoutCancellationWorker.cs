using System.Text.Json;
using Dapper;
using Npgsql;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Billing;

internal sealed class CheckoutCancellationWorker(NpgsqlDataSource database, MercadoPagoTest provider, TimeProvider clock)
{
    internal async Task ProcessNext(CancellationToken token)
    {
        var now = clock.GetUtcNow();
        await using var db = await database.OpenConnectionAsync(token);
        var request = await db.QuerySingleOrDefaultAsync<CancellationRequest>(new CommandDefinition("""
            WITH due AS (
                SELECT checkout_id FROM odonto.checkout_cancellation_requests
                WHERE state='pending' AND next_attempt_at<=@now
                ORDER BY next_attempt_at,checkout_id LIMIT 1 FOR UPDATE SKIP LOCKED
            )
            UPDATE odonto.checkout_cancellation_requests r
            SET attempts=r.attempts+1,next_attempt_at=@leaseUntil
            FROM due JOIN odonto.checkout_attempts a ON a.id=due.checkout_id
            WHERE r.checkout_id=due.checkout_id
            RETURNING a.id,a.clinic_id AS "ClinicId",a.provider_id AS "ProviderId",
                a.state,r.attempts,r.next_attempt_at AS "LeaseUntil"
            """, new { now, leaseUntil = now.AddSeconds(35) }, cancellationToken: token));
        if (request is null)
        {
            return;
        }

        var decision = await TryCancel(request, token);
        await using var tx = await db.BeginTransactionAsync(token);
        await BillingEndpoints.Get(db, request.ClinicId, tx, locked: true);
        var current = await db.QuerySingleOrDefaultAsync<string>(new CommandDefinition("""
            SELECT a.state FROM odonto.checkout_attempts a JOIN odonto.checkout_cancellation_requests r ON r.checkout_id=a.id
            WHERE a.id=@Id AND r.state='pending' AND r.next_attempt_at=@LeaseUntil
              AND a.provider_id IS NOT DISTINCT FROM @ProviderId
            FOR UPDATE OF r
            """, request, tx, cancellationToken: token));
        if (current is null)
        {
            return;
        }

        var state = Outcome(decision, current, request.Attempts);
        await db.ExecuteAsync(new CommandDefinition("""
            UPDATE odonto.checkout_attempts SET state='cancelled' WHERE id=@Id AND @state='cancelled';
            UPDATE odonto.checkout_cancellation_requests SET state=@state,next_attempt_at=@next
            WHERE checkout_id=@Id;
            """, new { request.Id, state, next = clock.GetUtcNow().AddSeconds(2 << Math.Min(7, request.Attempts - 1)) },
            tx, cancellationToken: token));
        await tx.CommitAsync(token);
    }

    private async Task<ProviderCancellation> TryCancel(CancellationRequest request, CancellationToken token)
    {
        if (request.State == "cancelled")
        {
            return ProviderCancellation.Confirmed;
        }
        if (string.IsNullOrWhiteSpace(request.ProviderId))
        {
            return ProviderCancellation.Review;
        }

        try
        {
            return await provider.Cancel(request.Id, request.ProviderId, token);
        }
        catch (Exception error) when (!token.IsCancellationRequested &&
            error is HttpRequestException or OperationCanceledException or JsonException or ApiException)
        {
            return ProviderCancellation.Pending;
        }
    }

    internal static string Outcome(ProviderCancellation decision, string current, int attempts) =>
        decision == ProviderCancellation.Confirmed || current == "cancelled" ? "cancelled" :
        decision == ProviderCancellation.Review || attempts >= 12 ? "review" : "pending";

    private sealed record CancellationRequest(Guid Id, Guid ClinicId, string? ProviderId, string State,
        int Attempts, DateTime LeaseUntil);
}
