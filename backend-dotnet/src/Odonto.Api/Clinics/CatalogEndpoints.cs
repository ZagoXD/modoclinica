using Dapper;
using Npgsql;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static class CatalogEndpoints
{
    internal static void MapCatalog(this RouteGroupBuilder api)
    {
        api.MapGet("/insurers", (HttpContext http, ClinicData data, int? offset) =>
            data.Read(http, (db, _, clinic) => db.QueryAsync<Insurer>("""
                SELECT id,name,code,active FROM odonto.insurers
                WHERE clinic_id=@clinic ORDER BY name,id LIMIT 50 OFFSET @offset
                """, new { clinic, offset = Math.Max(0, offset ?? 0) })));
        api.MapGet("/insurance-plans", (HttpContext http, ClinicData data, int? offset) =>
            data.Read(http, (db, _, clinic) => db.QueryAsync<InsurancePlan>("""
                SELECT p.id, p.name, p.code, p.active, p.insurer_id AS "InsurerId",
                       i.name AS "InsurerName", p.active AND i.active AS "Available"
                FROM odonto.insurance_plans p JOIN odonto.insurers i
                  ON i.id=p.insurer_id AND i.clinic_id=p.clinic_id
                WHERE p.clinic_id=@clinic ORDER BY p.name,p.id LIMIT 50 OFFSET @offset
                """, new { clinic, offset = Math.Max(0, offset ?? 0) })));
        api.MapGet("/procedures", (HttpContext http, ClinicData data, int? offset) =>
            data.Read(http, async (db, actor, clinic) => (await db.QueryAsync<ProcedureRow>($"""
                SELECT {ProcedureProjection} FROM odonto.procedures p
                WHERE p.clinic_id=@clinic AND (NOT @restricted OR (p.active AND
                  (NOT EXISTS(SELECT 1 FROM odonto.procedure_dentists d WHERE d.clinic_id=@clinic AND d.procedure_id=p.id)
                   OR EXISTS(SELECT 1 FROM odonto.procedure_dentists d WHERE d.clinic_id=@clinic
                             AND d.procedure_id=p.id AND d.dentist_id=@DentistId))))
                ORDER BY p.name,p.id LIMIT 50 OFFSET @offset
                """, new { clinic, restricted = actor.Role == "dentist", actor.DentistId, offset = Math.Max(0, offset ?? 0) }))
                .Select(row => new Procedure(row.Id, row.Code, row.Name, row.SpecialtyId, row.Duration,
                    row.BasePrice, row.BufferBefore, row.BufferAfter, row.Instructions, row.Active,
                    row.DentistIds.Cast<Guid>().ToArray())).ToArray()));
        api.MapPost("/insurers", (InsurerInput input, HttpContext http, ClinicData data) => SaveInsurer(null, input, http, data));
        api.MapPut("/insurers/{id:guid}", (Guid id, InsurerInput input, HttpContext http, ClinicData data) => SaveInsurer(id, input, http, data));
        api.MapPost("/insurance-plans", (InsurancePlanInput input, HttpContext http, ClinicData data) => SavePlan(null, input, http, data));
        api.MapPut("/insurance-plans/{id:guid}", (Guid id, InsurancePlanInput input, HttpContext http, ClinicData data) => SavePlan(id, input, http, data));
        api.MapPost("/procedures", (ProcedureInput input, HttpContext http, ClinicData data) => SaveProcedure(null, input, http, data));
        api.MapPut("/procedures/{id:guid}", (Guid id, ProcedureInput input, HttpContext http, ClinicData data) => SaveProcedure(id, input, http, data));
    }

    private const string ProcedureProjection = """
        p.id,p.code,p.name,p.specialty_id AS "SpecialtyId",p.duration,p.base_price AS "BasePrice",
        p.buffer_before AS "BufferBefore",p.buffer_after AS "BufferAfter",p.instructions,p.active,
        ARRAY(SELECT dentist_id FROM odonto.procedure_dentists d
              WHERE d.clinic_id=p.clinic_id AND d.procedure_id=p.id ORDER BY dentist_id) AS "DentistIds"
        """;

    private static Task<IResult> SaveInsurer(Guid? id, InsurerInput input, HttpContext http, ClinicData data)
    {
        var name = Input.Required(input.Name, "operadora", 180);
        var code = Input.Optional(input.Code, "código", 40);
        return data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var key = id ?? Guid.NewGuid();
            var affected = await db.ExecuteAsync(id is null ?
                "INSERT INTO odonto.insurers (id,clinic_id,name,code,active) VALUES (@key,@clinic,@name,@code,@Active)" :
                "UPDATE odonto.insurers SET name=@name,code=@code,active=@Active WHERE id=@key AND clinic_id=@clinic",
                new { key, clinic, name, code, input.Active }, tx);
            if (affected == 0)
            {
                throw ApiException.NotFound();
            }

            await Audit.AddAsync(db, tx, actor, "catalog.insurer.saved", key);
            return Result(id, key);
        });
    }

    private static Task<IResult> SavePlan(Guid? id, InsurancePlanInput input, HttpContext http, ClinicData data)
    {
        var name = Input.Required(input.Name, "plano", 180);
        var code = Input.Optional(input.Code, "código", 40);
        return data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var key = id ?? Guid.NewGuid();
            var insurer = await db.QuerySingleOrDefaultAsync<bool?>(
                "SELECT active FROM odonto.insurers WHERE clinic_id=@clinic AND id=@InsurerId",
                new { clinic, input.InsurerId }, tx) ?? throw ApiException.NotFound();
            if (input.Active && !insurer)
            {
                throw ApiException.Invalid("inactive_insurer", "Selecione uma operadora ativa.");
            }

            var affected = await db.ExecuteAsync(id is null ? """
                INSERT INTO odonto.insurance_plans (id,clinic_id,insurer_id,name,code,active)
                VALUES (@key,@clinic,@InsurerId,@name,@code,@Active)
                """ : """
                UPDATE odonto.insurance_plans SET name=@name,code=@code,active=@Active
                WHERE id=@key AND clinic_id=@clinic AND insurer_id=@InsurerId
                """, new { key, clinic, input.InsurerId, name, code, input.Active }, tx);
            if (affected == 0)
            {
                throw ApiException.NotFound();
            }

            await Audit.AddAsync(db, tx, actor, "catalog.plan.saved", key);
            return Result(id, key);
        });
    }

    private static Task<IResult> SaveProcedure(Guid? id, ProcedureInput input, HttpContext http, ClinicData data)
    {
        var name = Input.Required(input.Name, "nome", 180);
        var code = Input.Required(input.Code, "código", 40).ToUpperInvariant();
        var instructions = Input.Optional(input.Instructions, "orientações", 4000);
        var dentistIds = (input.DentistIds ?? []).Distinct().ToArray();
        if (input.Duration is < 1 or > 1440 || input.BasePrice is not { } price || !IsPrice(price) ||
            input.BufferBefore is < 0 or > 240 || input.BufferAfter is < 0 or > 240)
        {
            throw ApiException.Invalid("invalid_procedure", "Confira duração, margens e preço-base.");
        }

        return data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            if (input.SpecialtyId is { } specialtyId && !await db.QuerySingleAsync<bool>(
                "SELECT EXISTS(SELECT 1 FROM odonto.specialties WHERE id=@specialtyId AND clinic_id=@clinic AND active)",
                new { specialtyId, clinic }, tx))
            {
                throw ApiException.NotFound();
            }

            var dentists = await db.QuerySingleAsync<int>("""
                SELECT count(*)::int FROM odonto.dentists WHERE clinic_id=@clinic AND
                id=ANY(@dentistIds) AND state='active'
                """, new { clinic, dentistIds }, tx);
            if (dentists != dentistIds.Length)
            {
                throw ApiException.Invalid("invalid_eligibility", "Selecione apenas dentistas ativos da clínica.");
            }

            var key = id ?? Guid.NewGuid();
            var affected = await db.ExecuteAsync(id is null ? """
                INSERT INTO odonto.procedures (id,clinic_id,code,name,specialty_id,duration,base_price,
                                                buffer_before,buffer_after,instructions,active)
                VALUES (@key,@clinic,@code,@name,@SpecialtyId,@Duration,@price,@BufferBefore,@BufferAfter,
                        @instructions,@Active)
                """ : """
                UPDATE odonto.procedures SET code=@code,name=@name,specialty_id=@SpecialtyId,duration=@Duration,
                       base_price=@price,buffer_before=@BufferBefore,buffer_after=@BufferAfter,
                       instructions=@instructions,active=@Active WHERE id=@key AND clinic_id=@clinic
                """, new
            {
                key,
                clinic,
                code,
                name,
                input.SpecialtyId,
                input.Duration,
                price,
                input.BufferBefore,
                input.BufferAfter,
                instructions,
                input.Active
            }, tx);
            if (affected == 0)
            {
                throw ApiException.NotFound();
            }

            await db.ExecuteAsync("""
                DELETE FROM odonto.procedure_dentists WHERE clinic_id=@clinic AND procedure_id=@key;
                INSERT INTO odonto.procedure_dentists (clinic_id,procedure_id,dentist_id)
                SELECT @clinic,@key,unnest(CAST(@dentistIds AS uuid[]));
                """, new { clinic, key, dentistIds }, tx);
            await Audit.AddAsync(db, tx, actor, "catalog.procedure.saved", key);
            return Result(id, key);
        });
    }

    internal static bool IsPrice(decimal value) =>
        value >= 0 && value <= 9_999_999_999.99m && decimal.Round(value, 2) == value;

    internal static Task<bool> ActivePlan(NpgsqlConnection db, NpgsqlTransaction? tx, Guid clinic, Guid id) =>
        db.QuerySingleAsync<bool>("""
            SELECT EXISTS(SELECT 1 FROM odonto.insurance_plans p JOIN odonto.insurers i
              ON i.clinic_id=p.clinic_id AND i.id=p.insurer_id
              WHERE p.clinic_id=@clinic AND p.id=@id AND p.active AND i.active)
            """, new { clinic, id }, tx);

    private static IResult Result(Guid? old, Guid key) =>
        old is null ? TypedResults.Json(new { id = key }, statusCode: 201) : TypedResults.NoContent();
}

internal sealed record Insurer(Guid Id, string Name, string? Code, bool Active);
internal sealed record InsurerInput(string? Name, string? Code, bool Active);
internal sealed record InsurancePlan(Guid Id, string Name, string? Code, bool Active, Guid InsurerId,
    string InsurerName, bool Available);
internal sealed record InsurancePlanInput(string? Name, string? Code, Guid InsurerId, bool Active);
internal sealed record Procedure(Guid Id, string Code, string Name, Guid? SpecialtyId, int Duration,
    decimal BasePrice, int BufferBefore, int BufferAfter, string? Instructions, bool Active, Guid[] DentistIds);
internal sealed record ProcedureRow(Guid Id, string Code, string Name, Guid? SpecialtyId, int Duration,
    decimal BasePrice, int BufferBefore, int BufferAfter, string? Instructions, bool Active, Array DentistIds);
internal sealed record ProcedureInput(string? Code, string? Name, Guid? SpecialtyId, int Duration,
    decimal? BasePrice, int BufferBefore, int BufferAfter, string? Instructions, bool Active, Guid[]? DentistIds);
