using System.Net.Mail;
using Dapper;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;
using Odonto.Api.Identity;

namespace Odonto.Api.Messaging;

internal sealed class MailOutbox(IDataProtectionProvider protection)
{
    private readonly IDataProtector bodyProtector = protection.CreateProtector("odonto.mail-body.v1");

    internal Task Enqueue(
        NpgsqlConnection db, NpgsqlTransaction transaction, string email,
        string subject, string body, DateTimeOffset now, DateTimeOffset expires)
    {
        return db.ExecuteAsync("""
            INSERT INTO odonto.mail_outbox (id, recipient, subject, protected_body, next_attempt_at, expires_at)
            VALUES (@id, @email, @subject, @protectedBody, @now, @expires)
            """, new { id = Guid.NewGuid(), email, subject, protectedBody = bodyProtector.Protect(body), now, expires },
            transaction);
    }

    internal string Read(string value) => bodyProtector.Unprotect(value);
}

internal sealed class MailWorker(
    NpgsqlDataSource database, MailOutbox mail, AccountLinks links,
    IConfiguration config, TimeProvider clock, ILogger<MailWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await ProcessRecovery(stoppingToken);
                await Deliver(stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning("Transactional email worker error: {ErrorType}", error.GetType().Name);
            }
        }
    }

    private async Task ProcessRecovery(CancellationToken cancellationToken)
    {
        await using var db = await database.OpenConnectionAsync(cancellationToken);
        await using var transaction = await db.BeginTransactionAsync(cancellationToken);
        var request = await db.QueryFirstOrDefaultAsync<RecoveryWork>("""
            SELECT id, email FROM odonto.recovery_requests ORDER BY requested_at, id
            LIMIT 1 FOR UPDATE SKIP LOCKED
            """, transaction: transaction);
        if (request is null)
        {
            return;
        }

        var now = clock.GetUtcNow();
        var userId = await db.QuerySingleOrDefaultAsync<Guid?>("""
            SELECT u.id FROM odonto.users u
            WHERE u.email = @email AND u.active AND u.password_hash IS NOT NULL
              AND (u.clinic_id IS NULL OR EXISTS
                   (SELECT 1 FROM odonto.clinics c WHERE c.id = u.clinic_id AND c.state = 'active'))
            FOR UPDATE
            """, new { request.Email }, transaction);
        if (userId is { } eligible)
        {
            var recentlyIssued = await db.QuerySingleAsync<bool>("""
                SELECT EXISTS (SELECT 1 FROM odonto.account_links
                               WHERE user_id = @eligible AND purpose = 'reset' AND created_at > @since)
                """, new { eligible, since = now.AddMinutes(-1) }, transaction);
            if (!recentlyIssued)
            {
                await links.Issue(db, transaction, eligible, request.Email, "reset", now);
            }
        }

        await db.ExecuteAsync("DELETE FROM odonto.recovery_requests WHERE id = @id",
            new { request.Id }, transaction);
        await transaction.CommitAsync(cancellationToken);
    }

    private async Task Deliver(CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        await using var db = await database.OpenConnectionAsync(cancellationToken);
        await using var transaction = await db.BeginTransactionAsync(cancellationToken);
        await db.ExecuteAsync("DELETE FROM odonto.mail_outbox WHERE expires_at <= @now",
            new { now }, transaction);
        var item = await db.QueryFirstOrDefaultAsync<MailWork>("""
            SELECT id, recipient, subject, protected_body AS "ProtectedBody", attempts
            FROM odonto.mail_outbox WHERE next_attempt_at <= @now
            ORDER BY next_attempt_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
            """, new { now }, transaction);

        if (item is not null)
        {
            try
            {
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                timeout.CancelAfter(TimeSpan.FromSeconds(8));
                using var client = new SmtpClient(config["Mail:Host"], config.GetValue("Mail:Port", 1025));
                using var message = new MailMessage(
                    new MailAddress("acesso@modoclinica.example.test", "Modo Clínica"), new MailAddress(item.Recipient))
                {
                    Subject = item.Subject,
                    Body = mail.Read(item.ProtectedBody)
                };
                await client.SendMailAsync(message, timeout.Token);
                await db.ExecuteAsync("DELETE FROM odonto.mail_outbox WHERE id = @id",
                    new { item.Id }, transaction);
            }
            catch (Exception error) when (!cancellationToken.IsCancellationRequested)
            {
                logger.LogWarning("Transactional email {MailId} unavailable: {ErrorType}",
                    item.Id, error.GetType().Name);
                await db.ExecuteAsync("""
                    UPDATE odonto.mail_outbox SET attempts = attempts + 1, next_attempt_at = @next
                    WHERE id = @id
                    """, new { item.Id, next = now.AddSeconds(Math.Min(300, 10 * (1 + item.Attempts))) },
                    transaction);
            }
        }

        await transaction.CommitAsync(cancellationToken);
    }

    private sealed record MailWork(Guid Id, string Recipient, string Subject, string ProtectedBody, int Attempts);
    private sealed record RecoveryWork(Guid Id, string Email);
}
