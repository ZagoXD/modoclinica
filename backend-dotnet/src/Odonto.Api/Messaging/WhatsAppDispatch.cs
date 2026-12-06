using System.Globalization;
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
    internal static bool LiveEnabled(IConfiguration configuration) =>
        configuration.GetValue("WhatsApp:ProductionDemoEnabled", false) &&
        configuration["App:PublicOrigin"] == "https://modoclinica.com";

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
                   a.status,p.phone,p.whatsapp,p.age_group AS "AgeGroup",p.state AS "PatientState"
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
            job.AgeGroup != "adult" || phone is null || !AppointmentEligible(job, now))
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

        if (job.Mode == "simulator")
        {
            await Mark(db, tx, next.Id, "simulated");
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
            SELECT count(*)>=3 FROM odonto.whatsapp_jobs
            WHERE clinic_id=@ClinicId AND reserved_at IS NOT NULL
            """, next, tx);
        if (limitReached || !TryTemplate(job.Kind, configuration, out var template))
        {
            await Mark(db, tx, next.Id, "superseded");
            await tx.CommitAsync(token);
            return;
        }

        await db.ExecuteAsync("""
            UPDATE odonto.whatsapp_jobs SET state='sending', reserved_at=@now WHERE id=@Id
            """, new { next.Id, now }, tx);
        await tx.CommitAsync(token);
        string? sid = null;
        try
        {
            sid = await Send(job, phone, template!, billing.TimeZone, token);
        }
        catch (Exception error) when (!token.IsCancellationRequested)
        {
            logger.LogWarning("WhatsApp delivery requires review for job {JobId}: {ErrorType}", next.Id, error.GetType().Name);
        }

        // Serialize the response with callbacks, including callbacks that arrive during Send.
        await using var sent = await db.BeginTransactionAsync(token);
        await BillingEndpoints.Get(db, next.ClinicId, sent, locked: true);
        await db.ExecuteAsync("""
            UPDATE odonto.whatsapp_jobs SET provider_sid=@sid,last_status_at=@now,
                state=CASE
                    WHEN @sid IS NULL THEN 'review'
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
            """, new { sid, next.Id, job.Sender, now = clock.GetUtcNow() }, sent);
        await sent.CommitAsync(token);
    }

    private static bool AppointmentEligible(Delivery job, DateTimeOffset now) =>
        job.StartsAt > now.UtcDateTime &&
        (job.Kind == "cancellation" ? job.Status == "cancelled" : job.Status is "scheduled" or "confirmed");

    private static Task Mark(NpgsqlConnection db, NpgsqlTransaction transaction, long id, string state) =>
        db.ExecuteAsync("UPDATE odonto.whatsapp_jobs SET state=@state WHERE id=@id", new { id, state }, transaction);

    internal static bool TryTemplate(string kind, IConfiguration configuration, out string? sid)
    {
        sid = configuration[$"WhatsApp:Templates:{kind}"];
        return sid?.Length == 34 && sid.StartsWith("HX", StringComparison.Ordinal) &&
            sid.AsSpan(2).IndexOfAnyExcept("0123456789abcdefABCDEF") < 0;
    }

    private async Task<string?> Send(Delivery job, string phone, string template, string zone, CancellationToken token)
    {
        var account = configuration["WhatsApp:AccountSid"];
        var auth = configuration["WhatsApp:AuthToken"];
        if (string.IsNullOrWhiteSpace(account) || string.IsNullOrWhiteSpace(auth))
        {
            return null;
        }

        var start = TimeZoneInfo.ConvertTimeFromUtc(job.StartsAt, TimeZoneInfo.FindSystemTimeZoneById(zone));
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
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(token), cancellationToken: token);
        return json.RootElement.GetProperty("sid").GetString();
    }

    private sealed record JobKey(long Id, Guid ClinicId);
    private sealed record Delivery(string Kind, DateTime StartsAt, string ClinicName, string Sender, string Mode,
        bool Enabled, string Status, string? Phone, bool WhatsApp, string AgeGroup, string PatientState);
}
