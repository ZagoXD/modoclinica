using System.Text;
using System.Text.Json;
using Dapper;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static class GovernanceEndpoints
{
    internal static void MapGovernance(this RouteGroupBuilder api)
    {
        api.MapGet("/clinic/audit", AuditTrail);
        api.MapGet("/privacy/requests", ListRequests);
        api.MapPost("/privacy/requests", Open);
        api.MapPost("/privacy/requests/{id:guid}/verify", Verify);
        api.MapPost("/privacy/requests/{id:guid}/resolve", Resolve);
        api.MapPost("/privacy/requests/{id:guid}/export", PrepareExport);
        api.MapPost("/privacy/requests/{id:guid}/download", Download);
        api.MapGet("/clinic/support-grants", Grants);
        api.MapPost("/clinic/support-grants", Grant);
        api.MapPost("/clinic/support-grants/{id:guid}/revoke", Revoke);
        api.MapGet("/operations/support/{clinicId:guid}/diagnostics", Diagnostics).Produces<ClinicDiagnostics>();
    }

    private static Task<IEnumerable<AuditItem>> AuditTrail(HttpContext http, ClinicData data, int? offset) =>
        data.Read(http, (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            return db.QueryAsync<AuditItem>("""
                SELECT id,actor_id AS "ActorId",action,object_id AS "ObjectId",created_at AS "CreatedAt"
                FROM odonto.audit WHERE clinic_id=@clinic ORDER BY id DESC LIMIT 100 OFFSET @offset
                """, new { clinic, offset = Math.Max(0, offset ?? 0) });
        });

    private static Task<IEnumerable<PrivacyRequest>> ListRequests(HttpContext http, ClinicData data, int? offset) =>
        data.Read(http, (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            return db.QueryAsync<PrivacyRequest>("""
                SELECT id,kind,status,resolution,created_at AS "CreatedAt" FROM odonto.privacy_requests
                WHERE clinic_id=@clinic ORDER BY created_at DESC,id LIMIT 50 OFFSET @offset
                """, new { clinic, offset = Math.Max(0, offset ?? 0) });
        });

    private static Task<IResult> Open(PrivacyInput input, HttpContext http, ClinicData data)
    {
        var patients = (input.PatientIds ?? []).Distinct().ToArray();
        if (input.Kind is not ("access" or "correction" or "retention") ||
            patients.Length is < 1 or > 30)
        {
            throw ApiException.Invalid("invalid_privacy_request", "Informe a finalidade e os cadastros do titular.");
        }

        return Write(http, data, async (db, tx, actor, clinic) =>
        {
            var identities = (await db.QueryAsync<string?>(
                "SELECT cpf FROM odonto.patients WHERE clinic_id=@clinic AND id=ANY(@patients)",
                new { clinic, patients }, tx)).ToArray();
            if (identities.Length != patients.Length)
            {
                throw ApiException.NotFound();
            }

            if (identities.Length > 1 && (identities[0] is null || identities.Any(cpf => cpf != identities[0])))
            {
                throw ApiException.Invalid("different_subjects", "Cada protocolo deve tratar um único titular.");
            }

            var id = Guid.NewGuid();
            await db.ExecuteAsync("""
                INSERT INTO odonto.privacy_requests (id,clinic_id,patient_ids,kind,status)
                VALUES (@id,@clinic,@patients,@Kind,'open')
                """, new { id, clinic, patients, input.Kind }, tx);
            await Audit.AddAsync(db, tx, actor, "privacy.opened", id);
            return TypedResults.Json(new { id }, statusCode: 201);
        });
    }

    private static Task<IResult> Verify(Guid id, PrivacyVerification input, HttpContext http, ClinicData data)
    {
        if (!input.IdentityVerified)
        {
            throw ApiException.Invalid("identity_unverified", "Confirme a identidade ou representação do titular.");
        }

        return Write(http, data, async (db, tx, actor, clinic) =>
        {
            var request = await Load(db, tx, clinic, id);
            if (request.Status != "open")
            {
                throw ApiException.Conflict("invalid_privacy_state", "O protocolo já foi verificado ou resolvido.");
            }

            await db.ExecuteAsync("UPDATE odonto.privacy_requests SET status='verified' WHERE id=@id",
                new { id }, tx);
            await Audit.AddAsync(db, tx, actor, "privacy.verified", id);
            return TypedResults.NoContent();
        });
    }

    private static Task<IResult> Resolve(Guid id, PrivacyResolution input, HttpContext http, ClinicData data)
    {
        var resolution = Input.Required(input.Resolution, "desfecho", 1000);
        return Write(http, data, async (db, tx, actor, clinic) =>
        {
            var request = await Load(db, tx, clinic, id);
            if (request.Status != "verified")
            {
                throw ApiException.Conflict("privacy_not_verified", "Verifique o titular antes de encerrar o protocolo.");
            }

            await db.ExecuteAsync("""
                UPDATE odonto.privacy_requests SET status='resolved',resolution=@resolution WHERE id=@id;
                DELETE FROM odonto.privacy_exports WHERE clinic_id=@clinic AND request_id=@id;
                """, new { id, clinic, resolution }, tx);
            await Audit.AddAsync(db, tx, actor, "privacy.resolved", id);
            return TypedResults.NoContent();
        });
    }

    private static Task<IResult> PrepareExport(
        Guid id, HttpContext http, ClinicData data, IDataProtectionProvider keys, TimeProvider clock) =>
        Write(http, data, async (db, tx, actor, clinic) =>
        {
            var request = await Load(db, tx, clinic, id);
            if (request is not { Kind: "access", Status: "verified" })
            {
                throw ApiException.Conflict("export_unavailable", "Verifique um pedido de acesso antes de exportar.");
            }

            var rows = await db.QueryAsync<ExportItem>("""
                SELECT p.id, p.protected_card AS "ProtectedCard",
                  jsonb_build_object('name',p.name,'birthDate',p.date_of_birth,'cpf',p.cpf,
                    'phone',p.phone,'email',p.email,'planId',p.plan_id,
                    'responsibles',coalesce((SELECT jsonb_agg(jsonb_build_object('name',r.name,'relationship',r.relation,'legal',r.legal))
                      FROM odonto.responsibles r WHERE r.clinic_id=@clinic AND r.patient_id=p.id),'[]'::jsonb),
                    'appointments',coalesce((SELECT jsonb_agg(jsonb_build_object('start',a.starts_at,'end',a.ends_at,
                      'status',a.status,'mode',a.mode,'amount',a.amount,'currency',a.currency))
                      FROM odonto.appointments a WHERE a.clinic_id=@clinic AND a.patient_id=p.id),'[]'::jsonb),
                    'notes',coalesce((SELECT jsonb_agg(jsonb_build_object('body',n.body, 'createdAt',n.created_at))
                      FROM odonto.patient_notes n WHERE n.clinic_id=@clinic AND n.patient_id=p.id),'[]'::jsonb)
                    )::text AS "Payload"
                FROM odonto.patients p WHERE p.clinic_id=@clinic AND p.id=ANY(
                    SELECT unnest(patient_ids) FROM odonto.privacy_requests WHERE id=@id AND clinic_id=@clinic)
                ORDER BY p.id
                """, new { clinic, id }, tx);
            var cardProtector = keys.CreateProtector("odonto.patient-card.v1");
            var subjects = rows.Select(row => new
            {
                patientId = row.Id,
                card = row.ProtectedCard is null ? null : cardProtector.Unprotect(row.ProtectedCard),
                details = JsonSerializer.Deserialize<JsonElement>(row.Payload)
            }).ToArray();
            var payload = keys.CreateProtector("odonto.privacy-export.v1")
                .Protect(JsonSerializer.Serialize(new { protocol = id, subjects }));
            var expiresAt = clock.GetUtcNow().AddMinutes(30);
            await db.ExecuteAsync("""
                DELETE FROM odonto.privacy_exports WHERE clinic_id=@clinic AND expires_at<=now();
                INSERT INTO odonto.privacy_exports (request_id,clinic_id,protected_payload,expires_at)
                VALUES (@id,@clinic,@payload,@expiresAt)
                ON CONFLICT (request_id) DO UPDATE SET protected_payload=excluded.protected_payload,
                   expires_at=excluded.expires_at
                """, new { id, clinic, payload, expiresAt }, tx);
            await Audit.AddAsync(db, tx, actor, "privacy.export.prepared", id);
            return TypedResults.Ok(new { expiresAt });
        });

    private static Task<IResult> Download(
        Guid id, HttpContext http, ClinicData data, IDataProtectionProvider keys, TimeProvider clock) =>
        Write(http, data, async (db, tx, actor, clinic) =>
        {
            var payload = await db.QuerySingleOrDefaultAsync<string>("""
                DELETE FROM odonto.privacy_exports WHERE request_id=@id AND clinic_id=@clinic AND expires_at>@now
                RETURNING protected_payload
                """, new { id, clinic, now = clock.GetUtcNow() }, tx) ?? throw ApiException.NotFound();
            var contents = keys.CreateProtector("odonto.privacy-export.v1").Unprotect(payload);
            await Audit.AddAsync(db, tx, actor, "privacy.export.downloaded", id);
            http.Response.Headers.CacheControl = "no-store";
            return TypedResults.File(Encoding.UTF8.GetBytes(contents), "application/json", $"exportacao-{id}.json");
        });

    private static Task<IEnumerable<SupportGrant>> Grants(HttpContext http, ClinicData data, int? offset) =>
        data.Read(http, (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            return db.QueryAsync<SupportGrant>("""
                SELECT id,operator_id AS "OperatorId",ticket,purpose,expires_at AS "ExpiresAt",revoked_at AS "RevokedAt"
                FROM odonto.support_grants WHERE clinic_id=@clinic ORDER BY created_at DESC,id LIMIT 50 OFFSET @offset
                """, new { clinic, offset = Math.Max(0, offset ?? 0) });
        });

    private static Task<IResult> Grant(
        SupportInput input, HttpContext http, ClinicData data, TimeProvider clock)
    {
        var email = Input.Email(input.OperatorEmail);
        var ticket = Input.Required(input.Ticket, "ticket", 80);
        var purpose = Input.Required(input.Purpose, "finalidade", 300);
        if (input.Minutes is < 1 or > 240)
        {
            throw ApiException.Invalid("invalid_support_duration", "Informe o prazo de um a 240 minutos.");
        }

        return Write(http, data, async (db, tx, actor, clinic) =>
        {
            var operatorId = await db.QuerySingleOrDefaultAsync<Guid?>("""
                SELECT id FROM odonto.users WHERE email=@email AND role='operator' AND active
                """, new { email }, tx) ?? throw ApiException.NotFound();
            var id = Guid.NewGuid();
            var expiresAt = clock.GetUtcNow().AddMinutes(input.Minutes);
            await db.ExecuteAsync("""
                INSERT INTO odonto.support_grants (id,clinic_id,operator_id,ticket,purpose,expires_at)
                VALUES (@id,@clinic,@operatorId,@ticket,@purpose,@expiresAt)
                """, new { id, clinic, operatorId, ticket, purpose, expiresAt }, tx);
            await Audit.AddAsync(db, tx, actor, "support.granted", id);
            return TypedResults.Json(new { id, expiresAt }, statusCode: 201);
        });
    }

    private static Task<IResult> Revoke(Guid id, HttpContext http, ClinicData data) =>
        Write(http, data, async (db, tx, actor, clinic) =>
        {
            var updated = await db.ExecuteAsync("""
                UPDATE odonto.support_grants SET revoked_at=coalesce(revoked_at,now()) WHERE id=@id AND clinic_id=@clinic
                """, new { id, clinic }, tx);
            if (updated == 0)
            {
                throw ApiException.NotFound();
            }

            await Audit.AddAsync(db, tx, actor, "support.revoked", id);
            return TypedResults.NoContent();
        });

    private static async Task<IResult> Diagnostics(
        Guid clinicId, HttpContext http, SessionAccess access, NpgsqlDataSource database, TimeProvider clock)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("operator");
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var grant = await db.QueryFirstOrDefaultAsync<Guid?>("""
            SELECT id FROM odonto.support_grants WHERE clinic_id=@clinicId AND operator_id=@Id
              AND expires_at>@now AND revoked_at IS NULL ORDER BY expires_at LIMIT 1 FOR UPDATE
            """, new { clinicId, actor.Id, now = clock.GetUtcNow() }, tx) ?? throw ApiException.NotFound();
        var diagnostics = await db.QuerySingleAsync<ClinicDiagnostics>("""
            SELECT c.id,c.name,c.state,c.time_zone AS "TimeZone",s.plan
            FROM odonto.clinics c JOIN odonto.subscriptions s ON s.clinic_id=c.id WHERE c.id=@clinicId
            """, new { clinicId }, tx);
        await Audit.AddAsync(db, tx, actor, "support.diagnostics.read", grant, clinicId);
        await tx.CommitAsync(http.RequestAborted);
        http.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(diagnostics);
    }

    private static Task<IResult> Write(HttpContext http, ClinicData data,
        Func<NpgsqlConnection, NpgsqlTransaction, Actor, Guid, Task<IResult>> operation) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
            var result = await operation(db, tx, actor, clinic);
            await tx.CommitAsync(http.RequestAborted);
            return result;
        });

    private static async Task<PrivacyRequest> Load(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinic, Guid id) =>
        await db.QuerySingleOrDefaultAsync<PrivacyRequest>("""
            SELECT id,kind,status,resolution,created_at AS "CreatedAt" FROM odonto.privacy_requests
            WHERE id=@id AND clinic_id=@clinic FOR UPDATE
            """, new { clinic, id }, tx) ?? throw ApiException.NotFound();

    private sealed record ExportItem(Guid Id, string? ProtectedCard, string Payload);
}

internal sealed record AuditItem(long Id, Guid? ActorId, string Action, Guid? ObjectId, DateTime CreatedAt);
internal sealed record PrivacyInput(string? Kind, Guid[]? PatientIds);
internal sealed record PrivacyRequest(Guid Id, string Kind, string Status, string? Resolution, DateTime CreatedAt);
internal sealed record PrivacyVerification(bool IdentityVerified);
internal sealed record PrivacyResolution(string? Resolution);
internal sealed record SupportInput(string? OperatorEmail, string? Ticket, string? Purpose, int Minutes);
internal sealed record SupportGrant(Guid Id, Guid OperatorId, string Ticket, string Purpose, DateTime ExpiresAt, DateTime? RevokedAt);
internal sealed record ClinicDiagnostics(Guid Id, string Name, string State, string TimeZone, string Plan);
