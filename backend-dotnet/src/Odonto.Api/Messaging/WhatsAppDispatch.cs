using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Dapper;
using Npgsql;
using Odonto.Api.Billing;

namespace Odonto.Api.Messaging;

internal sealed class WhatsAppDispatch(
    NpgsqlDataSource database, IConfiguration configuration, IHttpClientFactory clients,
    TimeProvider clock, ILogger<WhatsAppDispatch> logger) : BackgroundService
{
    private const int DemoAttemptLimit = 3;

    internal static bool LiveEnabled(IConfiguration configuration) =>
        configuration.GetValue("WhatsApp:ProductionDemoEnabled", false) &&
        configuration["App:PublicOrigin"] == "https://modoclinica.com";

    internal static bool SimulationEnabled(IHostEnvironment environment, IConfiguration configuration) =>
        environment.IsDevelopment() ||
        (configuration["App:PublicOrigin"] == "https://dev.modoclinica.com" &&
         configuration.GetValue("WhatsApp:HostedSimulationEnabled", false));

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(2));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await Dispatch(stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning("WhatsApp worker failed: {ErrorType}", error.GetType().Name);
            }
        }
    }

    private async Task Dispatch(CancellationToken token)
    {
        var now = clock.GetUtcNow();
        await using var db = await database.OpenConnectionAsync(token);
        await db.ExecuteAsync("""
            UPDATE odonto.whatsapp_jobs SET state='review',last_status_at=@now
            WHERE state='sending' AND reserved_at<@staleBefore
            """, new { now, staleBefore = now.AddMinutes(-5) });
        var next = await db.QueryFirstOrDefaultAsync<JobKey>("""
            SELECT id, clinic_id AS "ClinicId" FROM odonto.whatsapp_jobs
            WHERE state='pending' AND run_at<=@now ORDER BY run_at,id LIMIT 1
            """, new { now });
        if (next is null)
        {
            return;
        }

        await using var tx = await db.BeginTransactionAsync(token);
        var billing = await BillingEndpoints.Get(db, next.ClinicId, tx, locked: true);
        var state = BillingEndpoints.State(billing, clock);
        var job = await db.QuerySingleOrDefaultAsync<Delivery>("""
            SELECT j.kind,j.starts_at AS "StartsAt",c.name AS "ClinicName",w.sender,w.mode,w.enabled,
                   a.status,p.phone,p.whatsapp,p.age_group AS "AgeGroup",p.state AS "PatientState",
                   j.attempts,(j.starts_at=a.starts_at AND j.invalidated_at IS NULL
                       AND NOT (j.kind=ANY(c.whatsapp_disabled_kinds))) AS "IsCurrent"
            FROM odonto.whatsapp_jobs j JOIN odonto.whatsapp_channels w ON w.clinic_id=j.clinic_id
            JOIN odonto.appointments a ON a.id=j.appointment_id AND a.clinic_id=j.clinic_id
            JOIN odonto.clinics c ON c.id=j.clinic_id
            JOIN odonto.patients p ON p.id=a.patient_id AND p.clinic_id=j.clinic_id
            WHERE j.id=@Id AND j.state='pending' AND j.run_at<=@now
            FOR UPDATE OF j
            """, new { next.Id, now }, tx);
        if (job is null)
        {
            return;
        }

        var phone = WhatsAppQueue.NormalizeDestination(job.Phone);
        if (!job.Enabled || !state.CanOperate || !job.WhatsApp || job.PatientState != "active" ||
            job.AgeGroup != "adult" || phone is null || !job.IsCurrent || !AppointmentEligible(job))
        {
            await Mark(db, tx, next.Id, "superseded");
            await tx.CommitAsync(token);
            return;
        }

        if (await db.QuerySingleAsync<bool>("""
                SELECT EXISTS (SELECT 1 FROM odonto.whatsapp_opt_out WHERE clinic_id=@ClinicId AND phone=@phone)
                """, new { next.ClinicId, phone }, tx))
        {
            await Mark(db, tx, next.Id, "superseded");
            await tx.CommitAsync(token);
            return;
        }

        var zone = TimeZoneInfo.FindSystemTimeZoneById(billing.TimeZone);
        var deliveryAt = WhatsAppSchedule.NextDelivery(now, job.StartsAt, job.Kind, zone);
        if (deliveryAt is null)
        {
            await Mark(db, tx, next.Id, "superseded");
            await tx.CommitAsync(token);
            return;
        }

        if (deliveryAt > now)
        {
            await db.ExecuteAsync("UPDATE odonto.whatsapp_jobs SET run_at=@deliveryAt WHERE id=@Id",
                new { next.Id, deliveryAt }, tx);
            await tx.CommitAsync(token);
            return;
        }

        if (job.Mode == "simulator")
        {
            var simulated = await WhatsAppQuota.Simulate(db, tx, next.ClinicId, next.Id, job.Kind, configuration, now);
            await Mark(db, tx, next.Id, simulated);
            await tx.CommitAsync(token);
            return;
        }

        if (!LiveEnabled(configuration) || state.Code != "demonstration" ||
            configuration.GetValue<Guid?>("App:DemoClinicId") != next.ClinicId ||
            phone != configuration["WhatsApp:DemoRecipient"] || job.Sender != configuration["WhatsApp:Sender"])
        {
            await Mark(db, tx, next.Id, "superseded");
            await tx.CommitAsync(token);
            return;
        }

        var limitReached = await db.QuerySingleAsync<bool>("""
            SELECT COALESCE(sum(attempts),0)>=@DemoAttemptLimit FROM odonto.whatsapp_jobs
            WHERE clinic_id=@ClinicId AND reserved_at IS NOT NULL
            """, new { next.ClinicId, DemoAttemptLimit }, tx);
        if (limitReached || !TryTemplate(job.Kind, configuration, out var template))
        {
            await Mark(db, tx, next.Id, "superseded");
            await tx.CommitAsync(token);
            return;
        }

        await db.ExecuteAsync("""
            UPDATE odonto.whatsapp_jobs SET state='sending', reserved_at=@now, attempts=attempts+1 WHERE id=@Id
            """, new { next.Id, now }, tx);
        await tx.CommitAsync(token);
        var result = new SendResult(null, "review");
        try
        {
            result = await Send(job, phone, template!, zone, token);
        }
        catch (Exception error) when (!token.IsCancellationRequested)
        {
            logger.LogWarning("WhatsApp delivery requires review for job {JobId}: {ErrorType}", next.Id, error.GetType().Name);
        }

        // Serialize the response with callbacks, including callbacks that arrive during Send.
        await using var sent = await db.BeginTransactionAsync(token);
        await BillingEndpoints.Get(db, next.ClinicId, sent, locked: true);
        var completedAt = clock.GetUtcNow();
        var retryAt = result.State == "retry" && job.Attempts + 1 < DemoAttemptLimit
            ? ScheduleRetry(job, completedAt, result.RetryDelay, zone) : null;
        var stateWithoutSid = result.State == "retry" ? "failed" : result.State;
        await db.ExecuteAsync("""
            UPDATE odonto.whatsapp_jobs SET provider_sid=@sid,last_status_at=@completedAt,
                run_at=CASE WHEN invalidated_at IS NULL THEN COALESCE(@retryAt,run_at) ELSE run_at END,
                state=CASE
                    WHEN @retryAt IS NOT NULL AND invalidated_at IS NULL THEN 'pending'
                    WHEN @sid IS NULL THEN @stateWithoutSid
                    WHEN EXISTS (
                        SELECT 1 FROM odonto.whatsapp_callbacks
                        WHERE sender=@Sender AND message_sid=@sid AND kind='status' AND status IN ('delivered','read')
                    ) THEN 'delivered'
                    WHEN EXISTS (
                        SELECT 1 FROM odonto.whatsapp_callbacks
                        WHERE sender=@Sender AND message_sid=@sid AND kind='status' AND status IN ('failed','undelivered')
                    ) THEN 'failed'
                    ELSE 'accepted'
                END
            WHERE id=@Id AND state='sending'
            """, new { sid = result.Sid, next.Id, job.Sender, completedAt, retryAt, stateWithoutSid }, sent);
        await sent.CommitAsync(token);
    }

    private static bool AppointmentEligible(Delivery job) =>
        job.Kind == "cancellation" ? job.Status == "cancelled" : job.Status is "scheduled" or "confirmed";

    private static DateTimeOffset? ScheduleRetry(Delivery job, DateTimeOffset now, TimeSpan? retryDelay, TimeZoneInfo zone)
    {
        var backoff = TimeSpan.FromSeconds(Math.Pow(2, job.Attempts + 1));
        var delay = retryDelay > backoff ? retryDelay.Value : backoff;
        if (delay >= job.StartsAt - now)
        {
            return null;
        }
        return WhatsAppSchedule.NextDelivery(now + delay, job.StartsAt, job.Kind, zone);
    }

    private static Task Mark(NpgsqlConnection db, NpgsqlTransaction transaction, long id, string state) =>
        db.ExecuteAsync("UPDATE odonto.whatsapp_jobs SET state=@state WHERE id=@id", new { id, state }, transaction);

    internal static bool TryTemplate(string kind, IConfiguration configuration, out string? sid)
    {
        sid = configuration[$"WhatsApp:Templates:{kind}"];
        return sid?.Length == 34 && sid.StartsWith("HX", StringComparison.Ordinal) &&
            sid.AsSpan(2).IndexOfAnyExcept("0123456789abcdefABCDEF") < 0;
    }

    private async Task<SendResult> Send(Delivery job, string phone, string template, TimeZoneInfo zone, CancellationToken token)
    {
        var account = configuration["WhatsApp:AccountSid"];
        var auth = configuration["WhatsApp:AuthToken"];
        if (string.IsNullOrWhiteSpace(account) || string.IsNullOrWhiteSpace(auth))
        {
            return new(null, "failed");
        }

        var start = TimeZoneInfo.ConvertTime(job.StartsAt, zone);
        var variables = new Dictionary<string, string>
        {
            ["1"] = job.ClinicName,
            ["2"] = start.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture),
            ["3"] = start.ToString("HH:mm", CultureInfo.InvariantCulture)
        };
        using var request = new HttpRequestMessage(HttpMethod.Post, $"2010-04-01/Accounts/{Uri.EscapeDataString(account)}/Messages.json");
        request.Headers.Authorization = new AuthenticationHeaderValue("Basic",
            Convert.ToBase64String(Encoding.UTF8.GetBytes($"{account}:{auth}")));
        request.Content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["From"] = "whatsapp:" + job.Sender,
            ["To"] = "whatsapp:" + phone,
            ["ContentSid"] = template,
            ["ContentVariables"] = JsonSerializer.Serialize(variables),
            ["StatusCallback"] = "https://modoclinica.com/api/v1/webhooks/twilio/status"
        });
        using var response = await clients.CreateClient("twilio").SendAsync(request, token);
        if (response.StatusCode == HttpStatusCode.TooManyRequests)
        {
            var retry = response.Headers.RetryAfter;
            return new(null, "retry", retry?.Delta ?? (retry?.Date - clock.GetUtcNow()));
        }

        if (!response.IsSuccessStatusCode)
        {
            return new(null, (int)response.StatusCode is >= 400 and < 500 ? "failed" : "review");
        }

        using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(token), cancellationToken: token);
        var sid = json.RootElement.GetProperty("sid").GetString();
        return string.IsNullOrWhiteSpace(sid) ? new(null, "review") : new(sid, "accepted");
    }

    private sealed record SendResult(string? Sid, string State, TimeSpan? RetryDelay = null);
    private sealed record JobKey(long Id, Guid ClinicId);
    private sealed record Delivery(string Kind, DateTime StartsAt, string ClinicName, string Sender, string Mode,
        bool Enabled, string Status, string? Phone, bool WhatsApp, string AgeGroup, string PatientState,
        short Attempts, bool IsCurrent);
}
