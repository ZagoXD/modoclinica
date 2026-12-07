using System.Security.Cryptography;
using System.Text;
using Dapper;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Clinics;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Messaging;

internal static class WhatsAppEndpoints
{
    internal const string StatusPath = "/api/v1/webhooks/twilio/status";
    internal const string InboundPath = "/api/v1/webhooks/twilio/inbound";

    internal static void Map(RouteGroupBuilder api)
    {
        api.MapPut("/operations/clinics/{clinicId:guid}/whatsapp", Configure);
        api.MapGet("/clinic/whatsapp/demo-channel", ReadDemoChannel);
        api.MapPut("/clinic/whatsapp/demo-channel", UpdateDemoChannel);
        api.MapDelete("/clinic/whatsapp/demo-channel", DetachDemo).Produces(204);
        api.MapGet("/clinic/whatsapp/activity", Activity);
        api.MapGet("/clinic/whatsapp/preferences", ReadPreferences);
        api.MapPut("/clinic/whatsapp/preferences", UpdatePreferences);
        WhatsAppInbox.Map(api);
    }

    private static Task<WhatsAppPreferences> ReadPreferences(HttpContext http, ClinicData data) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            return new WhatsAppPreferences(await db.QuerySingleAsync<string[]>(
                "SELECT whatsapp_disabled_kinds FROM odonto.clinics WHERE id=@clinic", new { clinic }));
        });

    private static Task<WhatsAppPreferences> UpdatePreferences(WhatsAppPreferences input, HttpContext http, ClinicData data) =>
        data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var disabled = input.DisabledKinds;
            if (disabled is null || disabled.Length > 4 || disabled.Distinct(StringComparer.Ordinal).Count() != disabled.Length ||
                disabled.Any(kind => kind is not ("receipt" or "reminder" or "reschedule" or "cancellation")))
            {
                throw ApiException.Invalid("invalid_whatsapp_preferences", "Confira os tipos de aviso de WhatsApp.");
            }

            await db.ExecuteAsync("""
                UPDATE odonto.clinics SET whatsapp_disabled_kinds=@disabled WHERE id=@clinic;
                UPDATE odonto.whatsapp_jobs SET state='superseded',invalidated_at=transaction_timestamp()
                WHERE clinic_id=@clinic AND state='pending' AND kind=ANY(@disabled);
                """, new { clinic, disabled }, tx);
            await Audit.AddAsync(db, tx, actor, "whatsapp.preferences.updated", clinic);
            return new WhatsAppPreferences(disabled);
        });

    private static async Task<IResult> Configure(
        Guid clinicId, ChannelInput input, HttpContext http, SessionAccess access,
        NpgsqlDataSource database, IConfiguration configuration, IWebHostEnvironment environment, TimeProvider clock)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("operator");
        var mode = ChannelMode(clinicId, configuration, environment);

        var sender = mode == "production_demo" ? configuration["WhatsApp:Sender"] : input.Sender;
        if (sender is null || !sender.StartsWith('+') || WhatsAppQueue.NormalizeDestination(sender) != sender)
        {
            throw ApiException.Invalid("invalid_sender", "Informe o remetente em formato internacional.");
        }

        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var subscription = await BillingEndpoints.Get(db, clinicId, tx, locked: true);
        if (mode == "production_demo" && BillingEndpoints.State(subscription, clock).Code != "demonstration")
        {
            throw ApiException.Forbidden();
        }

        if (input.Enabled)
        {
            await BillingEndpoints.RequirePaidAction(db, tx, clinicId);
        }
        await SaveChannel(db, tx, actor, clinicId, sender, mode, input.Enabled, clock.GetUtcNow());
        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.NoContent();
    }

    private static Task<DemoWhatsAppChannel> ReadDemoChannel(HttpContext http, ClinicData data,
        IConfiguration configuration, TimeProvider clock) => data.Read(http, async (db, actor, clinic) =>
    {
        actor.RequireRole("admin");
        var sender = DemoSender(clinic, configuration);
        var subscription = await BillingEndpoints.Get(db, clinic);
        if (!BillingEndpoints.HasActiveDemonstration(subscription, clock.GetUtcNow()))
        {
            throw ApiException.NotFound();
        }

        var status = await DemoChannelState(db, null, clinic, sender);
        return new DemoWhatsAppChannel(status.HasValue ? sender : null, status == true, status.HasValue);
    });

    private static async Task<DemoWhatsAppChannel> UpdateDemoChannel(DemoWhatsAppInput input, HttpContext http,
        SessionAccess access, NpgsqlDataSource database, IConfiguration configuration, TimeProvider clock)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("admin");
        var clinic = actor.RequireClinic();
        var sender = DemoSender(clinic, configuration);
        if (input.Enabled is not bool enabled)
        {
            throw ApiException.Invalid("invalid_channel_state", "Informe se o canal deve ficar ativo.");
        }
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var now = clock.GetUtcNow();
        await RequireActiveDemo(db, tx, clinic, now);

        if (await DemoChannelState(db, tx, clinic, sender) is null)
        {
            if (!enabled)
            {
                return new DemoWhatsAppChannel(null, false, false);
            }

            if (input.Sender?.Trim() != sender)
            {
                throw ApiException.Invalid("invalid_demo_sender", "Informe o número Twilio autorizado para esta demonstração.");
            }
        }

        if (enabled)
        {
            await BillingEndpoints.RequirePaidAction(db, tx, clinic);
        }
        await SaveChannel(db, tx, actor, clinic, sender, "production_demo", enabled, now);
        await tx.CommitAsync(http.RequestAborted);
        return new DemoWhatsAppChannel(sender, enabled, true);
    }

    private static Task<bool?> DemoChannelState(NpgsqlConnection db, NpgsqlTransaction? tx, Guid clinic, string sender) =>
        db.QuerySingleOrDefaultAsync<bool?>("""
            SELECT enabled FROM odonto.whatsapp_channels
            WHERE clinic_id=@clinic AND sender=@sender AND mode='production_demo'
            """, new { clinic, sender }, tx);

    private static async Task<IResult> DetachDemo(HttpContext http, SessionAccess access, NpgsqlDataSource database,
        IConfiguration configuration, TimeProvider clock)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("admin");
        var clinic = actor.RequireClinic();
        var sender = DemoSender(clinic, configuration);
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var now = clock.GetUtcNow();
        await RequireActiveDemo(db, tx, clinic, now);

        var changed = await db.ExecuteAsync("""
            DELETE FROM odonto.whatsapp_channels WHERE clinic_id=@clinic AND sender=@sender AND mode='production_demo'
            """, new { clinic, sender }, tx);
        if (changed != 0)
        {
            await db.ExecuteAsync("""
                UPDATE odonto.whatsapp_jobs SET invalidated_at=COALESCE(invalidated_at,@now),
                    state=CASE WHEN state='pending' THEN 'superseded' ELSE state END
                WHERE clinic_id=@clinic AND state IN ('pending','sending')
                """, new { clinic, now }, tx);
            await Audit.AddAsync(db, tx, actor, "whatsapp.channel.detached", clinic);
        }

        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.NoContent();
    }

    private static async Task RequireActiveDemo(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinic, DateTimeOffset now)
    {
        var subscription = await BillingEndpoints.Get(db, clinic, tx, locked: true);
        if (!BillingEndpoints.HasActiveDemonstration(subscription, now))
        {
            throw ApiException.NotFound();
        }
    }

    internal static string DemoSender(Guid clinic, IConfiguration configuration) =>
        Demonstration.IsConfiguredClinic(configuration, clinic) && WhatsAppDispatch.LiveEnabled(configuration) &&
        configuration["WhatsApp:Sender"] is { Length: > 0 } sender
            ? sender : throw ApiException.NotFound();

    private static async Task SaveChannel(NpgsqlConnection db, NpgsqlTransaction tx, Actor actor,
        Guid clinicId, string sender, string mode, bool enabled, DateTimeOffset now)
    {
        try
        {
            await db.ExecuteAsync("""
                INSERT INTO odonto.whatsapp_channels (clinic_id,sender,mode,enabled,changed_at)
                VALUES (@clinicId,@sender,@mode,@Enabled,@now)
                ON CONFLICT (clinic_id) DO UPDATE SET sender=excluded.sender,mode=excluded.mode,
                   enabled=excluded.enabled,changed_at=excluded.changed_at
                """, new { clinicId, sender, mode, enabled, now }, tx);
        }
        catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw ApiException.Conflict("sender_in_use", "O remetente pertence a outra clínica.");
        }

        await Audit.AddAsync(db, tx, actor, "whatsapp.channel.updated", clinicId, clinicId);
    }

    internal static string ChannelMode(Guid clinicId, IConfiguration configuration, IHostEnvironment environment)
    {
        if (configuration.GetValue<Guid?>("App:DemoClinicId") == clinicId && WhatsAppDispatch.LiveEnabled(configuration))
        {
            return "production_demo";
        }

        return WhatsAppDispatch.SimulationEnabled(environment, configuration) ? "simulator" : throw ApiException.NotFound();
    }

    private static Task<IEnumerable<WhatsAppActivity>> Activity(HttpContext http, ClinicData data) =>
        data.Read(http, (db, actor, clinic) =>
        {
            actor.RequireRole("admin", "reception");
            return db.QueryAsync<WhatsAppActivity>("""
                SELECT id, appointment_id AS "AppointmentId", kind,state,run_at AS "RunAt"
                FROM odonto.whatsapp_jobs WHERE clinic_id=@clinic ORDER BY id DESC LIMIT 50
                """, new { clinic });
        });

    internal static async Task<IResult> Callback(
        HttpContext http, NpgsqlDataSource database, IConfiguration configuration, TimeProvider clock,
        IDataProtectionProvider keys)
    {
        var request = http.Request;
        if (!request.HasFormContentType || request.QueryString.HasValue ||
            !WhatsAppDispatch.LiveEnabled(configuration))
        {
            throw ApiException.Forbidden();
        }

        var form = await request.ReadFormAsync(http.RequestAborted);
        var inbound = request.Path == InboundPath;
        var url = "https://modoclinica.com" + request.Path;
        var senderField = inbound ? form["To"] : form["From"];
        var patientField = inbound ? form["From"] : form["To"];
        var sender = configuration["WhatsApp:Sender"];
        var recipient = configuration["WhatsApp:DemoRecipient"];
        if (!Authentic(url, form, request.Headers["X-Twilio-Signature"], configuration["WhatsApp:AuthToken"]) ||
            form["AccountSid"] != configuration["WhatsApp:AccountSid"] ||
            senderField != "whatsapp:" + sender || patientField != "whatsapp:" + recipient ||
            string.IsNullOrWhiteSpace(sender) || string.IsNullOrWhiteSpace(recipient))
        {
            throw ApiException.Forbidden();
        }

        var sid = form["MessageSid"].ToString();
        if (sid.Length != 34 || sid.Any(character => !char.IsAsciiLetterOrDigit(character)))
        {
            throw ApiException.Invalid("invalid_message", "A mensagem informada é inválida.");
        }

        var clinicId = configuration.GetValue<Guid?>("App:DemoClinicId");
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        if (clinicId is null)
        {
            throw ApiException.Forbidden();
        }

        var subscription = await BillingEndpoints.Get(db, clinicId.Value, tx, locked: true);
        var enabledSender = await db.QuerySingleOrDefaultAsync<string>("""
            SELECT sender FROM odonto.whatsapp_channels WHERE clinic_id=@clinicId AND enabled
            """, new { clinicId }, tx);
        if (enabledSender != sender || BillingEndpoints.State(subscription, clock).Code != "demonstration")
        {
            throw ApiException.Forbidden();
        }

        var status = inbound ? "received" : form["MessageStatus"].ToString();
        if (status is not ("received" or "queued" or "sending" or "sent" or "delivered" or "read" or "failed" or "undelivered"))
        {
            return TypedResults.NoContent();
        }

        var now = clock.GetUtcNow();
        var inserted = await db.ExecuteAsync("""
            INSERT INTO odonto.whatsapp_callbacks (sender,message_sid,kind,status,received_at)
            VALUES (@sender,@sid,@kind,@status,@now) ON CONFLICT DO NOTHING
            """, new { sender, sid, kind = inbound ? "inbound" : "status", status, now }, tx);
        if (inserted == 1 && inbound)
        {
            var body = form["Body"].ToString().Trim();
            if (body.Equals("STOP", StringComparison.OrdinalIgnoreCase) || body.Equals("SAIR", StringComparison.OrdinalIgnoreCase))
            {
                await db.ExecuteAsync("""
                    INSERT INTO odonto.whatsapp_opt_out (clinic_id,phone,created_at)
                    VALUES (@clinicId,@recipient,@now) ON CONFLICT DO NOTHING
                    """, new { clinicId, recipient, now }, tx);
            }
            else if (form["ButtonPayload"] == "confirmar_horario")
            {
                var original = form["OriginalRepliedMessageSid"].ToString();
                if (!await ConfirmAppointment(db, tx, clinicId.Value, original, recipient, now))
                {
                    await WhatsAppInbox.Enqueue(db, tx, clinicId.Value, sid, "confirmation_review", recipient, body, keys, now);
                }
            }
            else if (body.Length > 0)
            {
                await WhatsAppInbox.Enqueue(db, tx, clinicId.Value, sid, "message", recipient, body, keys, now);
            }
        }
        else if (inserted == 1 && status is "delivered" or "read" or "failed" or "undelivered")
        {
            var state = status is "delivered" or "read" ? "delivered" : "failed";
            await db.ExecuteAsync("""
                UPDATE odonto.whatsapp_jobs SET state=@state,last_status_at=@now
                WHERE clinic_id=@clinicId AND provider_sid=@sid AND state IN ('accepted','failed')
                """, new { clinicId, sid, state, now }, tx);
        }

        await tx.CommitAsync(http.RequestAborted);
        return inbound ? TypedResults.Text("<Response/>", "application/xml") : TypedResults.NoContent();
    }

    private static async Task<bool> ConfirmAppointment(
        NpgsqlConnection db, NpgsqlTransaction tx, Guid clinic, string original, string recipient, DateTimeOffset now)
    {
        var target = await db.QuerySingleOrDefaultAsync<ConfirmationTarget>("""
            SELECT a.id,a.status,p.phone
            FROM odonto.whatsapp_jobs j
            JOIN odonto.appointments a ON a.clinic_id=j.clinic_id AND a.id=j.appointment_id AND a.starts_at=j.starts_at
            JOIN odonto.patients p ON p.clinic_id=a.clinic_id AND p.id=a.patient_id
            WHERE j.clinic_id=@clinic AND j.kind IN ('receipt','reminder','reschedule')
              AND j.provider_sid=@original AND j.invalidated_at IS NULL AND j.state IN ('accepted','delivered')
              AND a.status IN ('scheduled','confirmed') AND a.starts_at>@now
              AND p.whatsapp AND p.state='active' AND p.age_group='adult'
              AND NOT EXISTS (SELECT 1 FROM odonto.whatsapp_opt_out WHERE clinic_id=@clinic AND phone=@recipient)
            """, new { clinic, original, recipient, now }, tx);
        if (target is null || WhatsAppQueue.NormalizeDestination(target.Phone) != recipient)
        {
            return false;
        }

        if (target.Status == "scheduled")
        {
            await db.ExecuteAsync("""
                UPDATE odonto.appointments SET status='confirmed' WHERE clinic_id=@clinic AND id=@Id;
                INSERT INTO odonto.appointment_events (clinic_id,appointment_id,action,previous_status,status)
                VALUES (@clinic,@Id,'whatsapp_confirmed','scheduled','confirmed');
                """, new { clinic, target.Id }, tx);
            await DashboardEndpoints.NotifyAppointment(db, tx, clinic, target.Id, "confirmed");
        }

        return true;
    }

    private sealed record ConfirmationTarget(Guid Id, string Status, string? Phone);

    internal static bool Authentic(string url, IFormCollection form, string? signature, string? token)
    {
        if (string.IsNullOrWhiteSpace(signature) || string.IsNullOrWhiteSpace(token) ||
            form.Any(pair => pair.Value.Count != 1))
        {
            return false;
        }

        var canonical = new StringBuilder(url);
        foreach (var pair in form.OrderBy(pair => pair.Key, StringComparer.Ordinal))
        {
            canonical.Append(pair.Key).Append(pair.Value[0]);
        }
        var expected = Convert.ToBase64String(HMACSHA1.HashData(
            Encoding.UTF8.GetBytes(token), Encoding.UTF8.GetBytes(canonical.ToString())));
        return CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(signature));
    }
}

internal sealed record ChannelInput(string? Sender, bool Enabled);
internal sealed record DemoWhatsAppInput(bool? Enabled, string? Sender);
internal sealed record DemoWhatsAppChannel(string? Sender, bool Enabled, bool Linked);
internal sealed record WhatsAppPreferences(string[]? DisabledKinds);
internal sealed record WhatsAppActivity(long Id, Guid AppointmentId, string Kind, string State, DateTime RunAt);
