using System.Globalization;
using Dapper;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static class PatientEndpoints
{
    private const string Summary = """
        id,dentist_id AS "DentistId",name,age_group AS "AgeGroup",
        CASE WHEN cpf IS NULL THEN NULL ELSE '***.***.***-' || right(cpf, 2) END AS "CpfMasked",
        phone,email,whatsapp,plan_id AS "PlanId",state
        """;

    internal static void MapPatients(this RouteGroupBuilder api)
    {
        api.MapGet("/patients", (HttpContext http, ClinicData data, Guid? dentistId, string? state, int? offset) =>
            List(http, data, null, dentistId, state, offset));
        api.MapPost("/patients/search", (PatientSearch input, HttpContext http, ClinicData data) =>
            List(http, data, input.Search, input.DentistId, input.State, input.Offset));
        api.MapGet("/patients/{id:guid}", Get);
        api.MapPost("/patients", (PatientInput input, HttpContext http, ClinicData data, IDataProtectionProvider keys,
            TimeProvider clock) => Save(null, input, http, data, keys, clock));
        api.MapPut("/patients/{id:guid}", (Guid id, PatientInput input, HttpContext http, ClinicData data,
            IDataProtectionProvider keys, TimeProvider clock) => Save(id, input, http, data, keys, clock));
        api.MapGet("/patients/{id:guid}/responsibles", Responsibles);
        api.MapPost("/patients/{id:guid}/responsibles",
            (Guid id, ResponsibleInput input, HttpContext http, ClinicData data) => SaveResponsible(id, null, input, http, data));
        api.MapPut("/patients/{id:guid}/responsibles/{responsibleId:guid}",
            (Guid id, Guid responsibleId, ResponsibleInput input, HttpContext http, ClinicData data) =>
                SaveResponsible(id, responsibleId, input, http, data));
        api.MapGet("/patients/{id:guid}/notes", Notes);
        api.MapPost("/patients/{id:guid}/notes", AddNote);
    }

    private static Task<IEnumerable<PatientSummary>> List(
        HttpContext http, ClinicData data, string? search, Guid? dentistId, string? state, int? offset)
    {
        var term = Input.Optional(search, "busca", 180);
        var digits = term is null ? "" : new string(term.Where(char.IsAsciiDigit).ToArray());
        var pattern = term is null ? null : "%" + term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
        return data.Read(http, async (db, actor, clinic) =>
        {
            if (dentistId is { } requested)
            {
                actor.RequireDentistScope(requested);
                await DentistEndpoints.Find(db, null, clinic, requested);
            }

            var dentist = actor.Role == "dentist" ? actor.DentistId : dentistId;
            return await db.QueryAsync<PatientSummary>($"""
                SELECT {Summary} FROM odonto.patients
                WHERE clinic_id=@clinic AND (CAST(@dentist AS uuid) IS NULL OR dentist_id=@dentist)
                      AND (CAST(@state AS text) IS NULL OR state=@state)
                      AND (CAST(@pattern AS text) IS NULL OR name ILIKE @pattern
                           OR (length(@digits)>0 AND (cpf=@digits OR phone LIKE '%' || @digits || '%')))
                ORDER BY name,id LIMIT 50 OFFSET @offset
                """, new { clinic, dentist, state, pattern, digits, offset = Math.Max(0, offset ?? 0) });
        });
    }

    private static Task<PatientDetail> Get(Guid id, HttpContext http, ClinicData data, IDataProtectionProvider keys) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            await Scope(db, null, actor, clinic, id);
            var summary = await db.QuerySingleAsync<PatientSummary>(
                $"SELECT {Summary} FROM odonto.patients WHERE clinic_id=@clinic AND id=@id",
                new { clinic, id });
            var detail = await db.QuerySingleAsync<PrivatePatient>("""
                SELECT cpf,to_char(date_of_birth,'YYYY-MM-DD') AS "DateOfBirth",protected_card AS "ProtectedCard"
                FROM odonto.patients WHERE clinic_id=@clinic AND id=@id
                """, new { clinic, id });
            return new PatientDetail(summary, detail.Cpf, detail.DateOfBirth, detail.ProtectedCard is null
                ? null : keys.CreateProtector("odonto.patient-card.v1").Unprotect(detail.ProtectedCard));
        });

    private static Task<IResult> Save(
        Guid? id, PatientInput input, HttpContext http, ClinicData data, IDataProtectionProvider keys, TimeProvider clock)
    {
        var name = Input.Required(input.Name, "nome", 180);
        var cpf = PatientRules.Cpf(input.Cpf);
        var phone = PatientRules.Phone(input.Phone);
        var email = string.IsNullOrWhiteSpace(input.Email) ? null : Input.Email(input.Email);
        var requestedCard = Input.Optional(input.Card, "carteirinha", 80);
        var state = input.State ?? "draft";
        var ageGroup = input.AgeGroup ?? "unknown";
        if (ageGroup is not ("adult" or "minor" or "unknown") ||
            state is not ("draft" or "active" or "inactive") || input.WhatsApp && phone is null ||
            requestedCard is not null && (input.PlanId is null || input.ClearCard))
        {
            throw ApiException.Invalid("invalid_patient", "Confira faixa etária, contato e convênio.");
        }

        return data.Write<IResult>(http, ["admin", "reception"], async (db, tx, actor, clinic, _) =>
        {
            var patient = id ?? Guid.NewGuid();
            var old = id is null ? null : await Scope(db, tx, actor, clinic, patient);
            if (old is not null && old.DentistId != input.DentistId)
            {
                throw ApiException.Conflict("dentist_changed", "Crie um cadastro separado para outro dentista.");
            }

            if (state == "inactive" || old?.State == "inactive")
            {
                actor.RequireRole("admin");
            }

            var dentist = await DentistEndpoints.Find(db, tx, clinic, input.DentistId);
            var zone = await db.QuerySingleAsync<string>("SELECT time_zone FROM odonto.clinics WHERE id=@clinic",
                new { clinic }, tx);
            var today = BillingEndpoints.Today(clock, zone);
            if (input.DateOfBirth is { } birth &&
                (birth > today || (ageGroup == "minor") != PatientRules.IsMinor(birth, today) && ageGroup != "unknown"))
            {
                throw ApiException.Invalid("invalid_birth_date", "Confira a data de nascimento e a faixa etária.");
            }

            if (state == "active")
            {
                var responsible = await db.QueryFirstOrDefaultAsync<Responsible>("""
                    SELECT id,name,relation,phone,email,legal,primary_contact AS "PrimaryContact",active
                    FROM odonto.responsibles WHERE clinic_id=@clinic AND patient_id=@patient AND active
                    AND (NOT @requireLegal OR legal) ORDER BY primary_contact DESC LIMIT 1
                    """, new { clinic, patient, requireLegal = ageGroup == "minor" }, tx);
                if (ageGroup == "unknown" || dentist.State != "active" ||
                    ageGroup == "minor" && (input.DateOfBirth is null || responsible is null) ||
                    phone is null && email is null && responsible is null)
                {
                    throw ApiException.Invalid("patient_not_ready", "Complete os dados necessários para ativar o paciente.");
                }
            }

            if (input.PlanId is { } plan && (old?.PlanId != plan || requestedCard is not null) &&
                !await CatalogEndpoints.ActivePlan(db, tx, clinic, plan))
            {
                throw ApiException.Invalid("inactive_plan", "Selecione um plano ativo da clínica.");
            }

            if (cpf is not null)
            {
                var duplicate = await db.QuerySingleOrDefaultAsync<Guid?>("""
                    SELECT id FROM odonto.patients WHERE clinic_id=@clinic AND dentist_id=@DentistId
                      AND cpf=@cpf AND id<>@patient
                    """, new { clinic, input.DentistId, cpf, patient }, tx);
                if (duplicate is { } existing)
                {
                    return TypedResults.Problem(statusCode: 409, title: "CPF já cadastrado para este dentista.",
                        extensions: new Dictionary<string, object?> { ["code"] = "duplicate_cpf", ["patientId"] = existing });
                }
            }

            var repeatedPhone = phone is not null && await db.QuerySingleAsync<bool>("""
                SELECT EXISTS (SELECT 1 FROM odonto.patients WHERE clinic_id=@clinic AND dentist_id=@DentistId
                               AND phone=@phone AND id<>@patient)
                """, new { clinic, input.DentistId, phone, patient }, tx);
            var card = requestedCard is not null ? keys.CreateProtector("odonto.patient-card.v1").Protect(requestedCard)
                : input.ClearCard || input.PlanId is null || old?.PlanId != input.PlanId ? null : old?.Card;
            await db.ExecuteAsync(id is null ? """
                INSERT INTO odonto.patients (id,clinic_id,dentist_id,name,age_group,date_of_birth,cpf,phone,
                    email,whatsapp,plan_id,protected_card,state)
                VALUES (@patient,@clinic,@DentistId,@name,@ageGroup,CAST(@birthDate AS date),@cpf,@phone,
                    @email,@WhatsApp,@PlanId,@card,@state)
                """ : """
                UPDATE odonto.patients SET name=@name,age_group=@ageGroup,date_of_birth=CAST(@birthDate AS date),
                    cpf=@cpf,phone=@phone,email=@email,whatsapp=@WhatsApp,plan_id=@PlanId,protected_card=@card,state=@state
                WHERE clinic_id=@clinic AND id=@patient
                """, new
            {
                patient,
                clinic,
                input.DentistId,
                name,
                ageGroup,
                birthDate = input.DateOfBirth?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                cpf,
                phone,
                email,
                input.WhatsApp,
                input.PlanId,
                card,
                state
            }, tx);
            await Audit.AddAsync(db, tx, actor, "patient.saved", patient);
            return TypedResults.Json(new { id = patient, repeatedPhone }, statusCode: id is null ? 201 : 200);
        });
    }

    private static Task<IEnumerable<Responsible>> Responsibles(Guid id, HttpContext http, ClinicData data) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            await Scope(db, null, actor, clinic, id);
            return await db.QueryAsync<Responsible>("""
                SELECT id,name,relation,phone,email,legal,primary_contact AS "PrimaryContact",active
                FROM odonto.responsibles WHERE clinic_id=@clinic AND patient_id=@id ORDER BY primary_contact DESC,name,id
                """, new { clinic, id });
        });

    private static Task<IResult> SaveResponsible(
        Guid id, Guid? responsibleId, ResponsibleInput input, HttpContext http, ClinicData data)
    {
        var name = Input.Required(input.Name, "nome", 180);
        var relation = Input.Required(input.Relation, "vínculo", 80);
        var phone = PatientRules.Phone(input.Phone);
        var email = string.IsNullOrWhiteSpace(input.Email) ? null : Input.Email(input.Email);
        if (phone is null && email is null)
        {
            throw ApiException.Invalid("invalid_contact", "Informe telefone ou e-mail do responsável.");
        }

        return data.Write<IResult>(http, ["admin", "reception"], async (db, tx, actor, clinic, _) =>
        {
            var patient = await Scope(db, tx, actor, clinic, id);
            var key = responsibleId ?? Guid.NewGuid();
            if (input.PrimaryContact && input.Active)
            {
                await db.ExecuteAsync("""
                    UPDATE odonto.responsibles SET primary_contact=false
                    WHERE clinic_id=@clinic AND patient_id=@id AND id<>@key AND primary_contact
                    """, new { clinic, id, key }, tx);
            }

            var changed = await db.ExecuteAsync(responsibleId is null ? """
                INSERT INTO odonto.responsibles (id,clinic_id,patient_id,name,relation,phone,email,legal,primary_contact,active)
                VALUES (@key,@clinic,@id,@name,@relation,@phone,@email,@Legal,@PrimaryContact,@Active)
                """ : """
                UPDATE odonto.responsibles SET name=@name,relation=@relation,phone=@phone,email=@email,
                  legal=@Legal,primary_contact=@PrimaryContact,active=@Active
                WHERE clinic_id=@clinic AND patient_id=@id AND id=@key
                """, new { clinic, id, key, name, relation, phone, email, input.Legal, input.PrimaryContact, input.Active }, tx);
            if (changed == 0)
            {
                throw ApiException.NotFound();
            }

            if (patient.State == "active" && (patient.AgeGroup == "minor" || !patient.HasContact))
            {
                var eligible = await db.QuerySingleAsync<bool>("""
                    SELECT EXISTS(SELECT 1 FROM odonto.responsibles WHERE clinic_id=@clinic AND patient_id=@id
                       AND active AND (NOT @requireLegal OR legal))
                    """, new { clinic, id, requireLegal = patient.AgeGroup == "minor" }, tx);
                if (!eligible)
                {
                    throw ApiException.Conflict("responsible_required", "Mantenha um responsável elegível neste cadastro ativo.");
                }
            }

            await Audit.AddAsync(db, tx, actor, "patient.responsible.saved", key);
            return TypedResults.Json(new { id = key }, statusCode: responsibleId is null ? 201 : 200);
        });
    }

    private static Task<IEnumerable<PatientNote>> Notes(Guid id, HttpContext http, ClinicData data, int? offset) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            await Scope(db, null, actor, clinic, id);
            actor.RequireNotes();
            return await db.QueryAsync<PatientNote>("""
                SELECT n.id,n.body,n.author_id AS "AuthorId",u.display_name AS "AuthorName",
                       n.parent_id AS "ParentId",n.created_at AS "CreatedAt"
                FROM odonto.patient_notes n LEFT JOIN odonto.users u ON u.id=n.author_id AND u.clinic_id=n.clinic_id
                WHERE n.clinic_id=@clinic AND n.patient_id=@id ORDER BY n.created_at DESC,n.id DESC LIMIT 50 OFFSET @offset
                """, new { clinic, id, offset = Math.Max(0, offset ?? 0) });
        });

    private static Task<IResult> AddNote(Guid id, NoteInput input, HttpContext http, ClinicData data)
    {
        var content = Input.Required(input.Body, "nota", 4000);
        return data.Write<IResult>(http, ["admin", "reception", "dentist"], async (db, tx, actor, clinic, _) =>
        {
            await Scope(db, tx, actor, clinic, id);
            actor.RequireNotes();
            if (input.ParentId is { } parentId)
            {
                var original = await db.QuerySingleOrDefaultAsync<NoteAuthor>("""
                    SELECT author_id AS "AuthorId" FROM odonto.patient_notes
                    WHERE id=@parentId AND clinic_id=@clinic AND patient_id=@id
                    """, new { parentId, clinic, id }, tx) ?? throw ApiException.NotFound();
                if (actor.Role != "admin" && original.AuthorId != actor.Id)
                {
                    throw ApiException.Forbidden();
                }
            }

            var key = Guid.NewGuid();
            await db.ExecuteAsync("""
                INSERT INTO odonto.patient_notes (id,clinic_id,patient_id,author_id,body,parent_id)
                VALUES (@key,@clinic,@id,@actorId,@content,@ParentId)
                """, new { key, clinic, id, actorId = actor.Id, content, input.ParentId }, tx);
            await Audit.AddAsync(db, tx, actor, "patient.note.added", key);
            return TypedResults.Json(new { id = key }, statusCode: 201);
        });
    }

    internal static async Task<ScopedPatient> Scope(
        NpgsqlConnection db, NpgsqlTransaction? tx, Actor actor, Guid clinic, Guid id)
    {
        var patient = await db.QuerySingleOrDefaultAsync<ScopedPatient>("""
            SELECT dentist_id AS "DentistId",plan_id AS "PlanId",state,age_group AS "AgeGroup",
                   protected_card AS card, phone IS NOT NULL OR email IS NOT NULL AS "HasContact"
            FROM odonto.patients WHERE clinic_id=@clinic AND id=@id
            """, new { clinic, id }, tx) ?? throw ApiException.NotFound();
        actor.RequireDentistScope(patient.DentistId);
        return patient;
    }

    private sealed record PrivatePatient(string? Cpf, string? DateOfBirth, string? ProtectedCard);
    private sealed record NoteAuthor(Guid? AuthorId);
}

internal sealed record PatientInput(Guid DentistId, string? Name, string? AgeGroup, DateOnly? DateOfBirth,
    string? Cpf, string? Phone, string? Email, bool WhatsApp, Guid? PlanId, string? Card, bool ClearCard, string? State);
internal sealed record PatientSearch(string? Search, Guid? DentistId, string? State, int? Offset);
internal sealed record PatientSummary(Guid Id, Guid DentistId, string Name, string AgeGroup, string? CpfMasked,
    string? Phone, string? Email, bool WhatsApp, Guid? PlanId, string State);
internal sealed record PatientDetail(PatientSummary Patient, string? Cpf, string? DateOfBirth, string? Card);
internal sealed record ScopedPatient(Guid DentistId, Guid? PlanId, string State, string AgeGroup, string? Card, bool HasContact);
internal sealed record Responsible(Guid Id, string Name, string Relation, string? Phone, string? Email, bool Legal,
    bool PrimaryContact, bool Active);
internal sealed record ResponsibleInput(string? Name, string? Relation, string? Phone, string? Email, bool Legal,
    bool PrimaryContact, bool Active);
internal sealed record NoteInput(string? Body, Guid? ParentId);
internal sealed record PatientNote(Guid Id, string Body, Guid? AuthorId, string? AuthorName, Guid? ParentId, DateTime CreatedAt);
