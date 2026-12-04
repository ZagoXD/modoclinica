using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Dapper;
using Npgsql;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static class PriceEndpoints
{
    internal static void MapPrices(this RouteGroupBuilder api)
    {
        api.MapGet("/price-tables", List);
        api.MapGet("/price-tables/{id:guid}/lines", Lines);
        api.MapPost("/price-tables", (TableInput input, HttpContext http, ClinicData data) =>
            SaveTable(null, input, http, data));
        api.MapPut("/price-tables/{id:guid}", (Guid id, TableInput input, HttpContext http, ClinicData data) =>
            SaveTable(id, input, http, data));
        api.MapPut("/price-tables/{id:guid}/lines/{procedureId:guid}", SaveLine);
        api.MapPost("/quotes", (QuoteInput input, HttpContext http, ClinicData data) =>
            data.Read(http, (db, actor, clinic) => Resolve(db, null, actor, clinic, input)));
    }

    private static Task<IEnumerable<PriceTable>> List(HttpContext http, ClinicData data, int? offset) =>
        data.Read(http, (db, actor, clinic) => db.QueryAsync<PriceTable>("""
            SELECT id,name,scope,unit_id AS "UnitId",dentist_id AS "DentistId",plan_id AS "PlanId",active
            FROM odonto.price_tables WHERE clinic_id=@clinic
            AND (NOT @restricted OR active AND (dentist_id IS NULL OR dentist_id=@DentistId))
            ORDER BY name,id LIMIT 50 OFFSET @offset
            """, new { clinic, restricted = actor.Role == "dentist", actor.DentistId, offset = Math.Max(0, offset ?? 0) }));

    private static Task<IEnumerable<PriceLine>> Lines(Guid id, HttpContext http, ClinicData data, int? offset) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            var table = await Table(db, null, clinic, id);
            if (actor.Role == "dentist" && !table.Active)
            {
                throw ApiException.NotFound();
            }

            if (table.DentistId is { } dentist)
            {
                actor.RequireDentistScope(dentist);
            }

            return await db.QueryAsync<PriceLine>("""
                SELECT procedure_id AS "ProcedureId",amount,duration,active
                FROM odonto.price_lines WHERE clinic_id=@clinic AND table_id=@id
                AND (NOT @restricted OR effective)
                ORDER BY procedure_id LIMIT 50 OFFSET @offset
                """, new { clinic, id, restricted = actor.Role == "dentist", offset = Math.Max(0, offset ?? 0) });
        });

    private static Task<IResult> SaveTable(Guid? id, TableInput input, HttpContext http, ClinicData data)
    {
        var name = Input.Required(input.Name, "tabela", 160);
        var scope = input.Scope;
        if (scope is not ("clinic" or "unit" or "dentist" or "insurance") ||
            (scope == "unit") != input.UnitId.HasValue ||
            (scope == "dentist") != input.DentistId.HasValue ||
            (scope == "insurance") != input.PlanId.HasValue)
        {
            throw ApiException.Invalid("invalid_price_scope", "Informe apenas o alvo do escopo da tabela.");
        }

        return data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            if (input.UnitId is { } unit)
            {
                await ClinicData.RequireUnit(db, tx, clinic, unit, active: input.Active);
            }
            if (input.DentistId is { } dentist)
            {
                var found = await DentistEndpoints.Find(db, tx, clinic, dentist);
                if (input.Active && found.State != "active")
                {
                    throw ApiException.Invalid("inactive_dentist", "Selecione um dentista ativo.");
                }
            }
            if (input.PlanId is { } plan && !await db.QuerySingleAsync<bool>("""
                SELECT EXISTS(SELECT 1 FROM odonto.insurance_plans WHERE id=@plan AND clinic_id=@clinic)
                """, new { clinic, plan }, tx))
            {
                throw ApiException.NotFound();
            }
            if (input.Active && input.PlanId is { } activePlan &&
                !await CatalogEndpoints.ActivePlan(db, tx, clinic, activePlan))
            {
                throw ApiException.Invalid("inactive_plan", "Selecione um plano ativo.");
            }

            var key = id ?? Guid.NewGuid();
            var affected = await db.ExecuteAsync(id is null ? """
                INSERT INTO odonto.price_tables (id,clinic_id,name,scope,unit_id,dentist_id,plan_id,active)
                VALUES (@key,@clinic,@name,@scope,@UnitId,@DentistId,@PlanId,@Active)
                """ : """
                UPDATE odonto.price_tables SET name=@name,scope=@scope,unit_id=@UnitId,dentist_id=@DentistId,
                    plan_id=@PlanId,active=@Active WHERE id=@key AND clinic_id=@clinic
                """, new { key, clinic, name, scope, input.UnitId, input.DentistId, input.PlanId, input.Active }, tx);
            if (affected == 0)
            {
                throw ApiException.NotFound();
            }

            await Audit.AddAsync(db, tx, actor, "price.table.saved", key);
            return id is null ? TypedResults.Json(new { id = key }, statusCode: 201) : TypedResults.NoContent();
        });
    }

    private static Task<IResult> SaveLine(
        Guid id, Guid procedureId, LineInput input, HttpContext http, ClinicData data)
    {
        if (input.Amount is not { } amount || !CatalogEndpoints.IsPrice(amount) || input.Duration is < 1 or > 1440)
        {
            throw ApiException.Invalid("invalid_price", "Confira o valor em BRL e a duração.");
        }

        return data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            await Table(db, tx, clinic, id);
            if (!await db.QuerySingleAsync<bool>("""
                SELECT EXISTS(SELECT 1 FROM odonto.procedures WHERE clinic_id=@clinic AND id=@procedureId
                              AND (NOT @Active OR active))
                """, new { clinic, procedureId, input.Active }, tx))
            {
                throw ApiException.NotFound();
            }

            await db.ExecuteAsync("""
                INSERT INTO odonto.price_lines (clinic_id,table_id,procedure_id,amount,duration,active)
                VALUES (@clinic,@id,@procedureId,@amount,@Duration,@Active)
                ON CONFLICT (clinic_id,table_id,procedure_id) DO UPDATE
                  SET amount=excluded.amount,duration=excluded.duration,active=excluded.active
                """, new { clinic, id, procedureId, amount, input.Duration, input.Active }, tx);
            await Audit.AddAsync(db, tx, actor, "price.line.saved", id);
            return TypedResults.NoContent();
        });
    }

    internal static async Task<Quote> Resolve(
        NpgsqlConnection db, NpgsqlTransaction? tx, Actor actor, Guid clinic, QuoteInput input)
    {
        var placement = await CheckContext(db, tx, actor, clinic, input);
        var planId = placement.Plan?.Id;
        var matched = await db.QueryFirstOrDefaultAsync<AppliedLine>("""
            SELECT l.table_id AS "TableId", t.name AS "TableName", l.scope,l.amount,l.duration
            FROM odonto.price_lines l JOIN odonto.price_tables t ON t.clinic_id=l.clinic_id AND t.id=l.table_id
            WHERE l.clinic_id=@clinic AND l.procedure_id=@ProcedureId AND l.effective AND
              ((CAST(@planId AS uuid) IS NOT NULL AND l.scope='insurance' AND l.scope_id=@planId) OR
               (CAST(@planId AS uuid) IS NULL AND
                ((l.scope='dentist' AND l.scope_id=@DentistId) OR (l.scope='unit' AND l.scope_id=@UnitId) OR
                 (l.scope='clinic' AND l.scope_id=@clinic))))
            ORDER BY CASE l.scope WHEN 'insurance' THEN 1 WHEN 'dentist' THEN 2 WHEN 'unit' THEN 3 ELSE 4 END
            LIMIT 1
            """, new { clinic, input.ProcedureId, planId, input.DentistId, input.UnitId }, tx);
        if (planId.HasValue && matched is null)
        {
            throw ApiException.Conflict("missing_plan_rate", "Sem tarifa para este plano e procedimento.");
        }

        var amount = matched?.Amount ?? placement.Procedure.BasePrice;
        var duration = matched?.Duration ?? placement.Procedure.Duration;
        var source = matched?.Scope ?? "base";
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
            FormattableString.Invariant($"{input}|{planId}|{amount:F2}|{duration}|{source}|{matched?.TableId}"))));
        return new Quote(key, input.Mode!, planId, placement.Plan?.Name, amount, "BRL", duration,
            source, matched?.TableId, matched?.TableName);
    }

    internal static async Task<Placement> CheckContext(
        NpgsqlConnection db, NpgsqlTransaction? tx, Actor actor, Guid clinic, QuoteInput input)
    {
        actor.RequireDentistScope(input.DentistId);
        var patient = await PatientEndpoints.Scope(db, tx, actor, clinic, input.PatientId);
        if (patient.DentistId != input.DentistId)
        {
            throw ApiException.Invalid("patient_dentist", "Selecione um paciente cadastrado para este dentista.");
        }

        if (patient.State != "active" || input.Mode is not ("private" or "insurance"))
        {
            throw ApiException.Invalid("invalid_quote_context", "Selecione paciente ativo e modalidade.");
        }

        var plan = input.Mode == "insurance" ? await db.QuerySingleOrDefaultAsync<ActivePlan>("""
            SELECT p.id,p.name FROM odonto.insurance_plans p JOIN odonto.insurers i
               ON i.clinic_id=p.clinic_id AND i.id=p.insurer_id
            WHERE p.clinic_id=@clinic AND p.id=@plan AND p.active AND i.active
            """, new { clinic, plan = patient.PlanId }, tx) : null;
        if (input.Mode == "insurance" && plan is null)
        {
            throw ApiException.Conflict("plan_unavailable", "Selecione um plano ativo no cadastro do paciente.");
        }

        var procedure = await db.QuerySingleOrDefaultAsync<ActiveProcedure>("""
            SELECT p.id,p.duration,p.base_price AS "BasePrice",p.buffer_before AS "BufferBefore",
                   p.buffer_after AS "BufferAfter"
            FROM odonto.procedures p WHERE p.clinic_id=@clinic AND p.id=@ProcedureId AND p.active AND
            (NOT EXISTS (SELECT 1 FROM odonto.procedure_dentists e
                         WHERE e.clinic_id=@clinic AND e.procedure_id=p.id)
             OR EXISTS (SELECT 1 FROM odonto.procedure_dentists e
                        WHERE e.clinic_id=@clinic AND e.procedure_id=p.id AND e.dentist_id=@DentistId))
            """, new { clinic, input.ProcedureId, input.DentistId }, tx) ?? throw ApiException.NotFound();
        var dentist = await DentistEndpoints.Find(db, tx, clinic, input.DentistId);
        var link = await db.QuerySingleAsync<bool>("""
            SELECT EXISTS (SELECT 1 FROM odonto.dentist_units d JOIN odonto.units u
                ON u.clinic_id=d.clinic_id AND u.id=d.unit_id
                WHERE d.clinic_id=@clinic AND d.dentist_id=@DentistId AND d.unit_id=@UnitId AND u.active)
            """, new { clinic, input.DentistId, input.UnitId }, tx);
        if (dentist.State != "active" || !link)
        {
            throw ApiException.Invalid("invalid_assignment", "O dentista não está ativo nesta unidade.");
        }

        return new Placement(procedure, dentist, plan);
    }

    private static async Task<PriceTable> Table(NpgsqlConnection db, NpgsqlTransaction? tx, Guid clinic, Guid id) =>
        await db.QuerySingleOrDefaultAsync<PriceTable>("""
            SELECT id,name,scope,unit_id AS "UnitId",dentist_id AS "DentistId",plan_id AS "PlanId",active
            FROM odonto.price_tables WHERE clinic_id=@clinic AND id=@id
            """, new { clinic, id }, tx) ?? throw ApiException.NotFound();

    private sealed record AppliedLine(Guid TableId, string TableName, string Scope, decimal Amount, int? Duration);
}

internal sealed record PriceTable(Guid Id, string Name, string Scope, Guid? UnitId, Guid? DentistId, Guid? PlanId, bool Active);
internal sealed record TableInput(string? Name, string? Scope, Guid? UnitId, Guid? DentistId, Guid? PlanId, bool Active);
internal sealed record PriceLine(Guid ProcedureId, decimal Amount, int? Duration, bool Active);
internal sealed record LineInput(decimal? Amount, int? Duration, bool Active);
internal sealed record QuoteInput(Guid PatientId, Guid DentistId, Guid UnitId, Guid ProcedureId, string? Mode);
internal sealed record Quote(string Key, string Mode, Guid? PlanId, string? PlanName, decimal Amount,
    string Currency, int Duration, string Source, Guid? TableId, string? TableName);
internal sealed record ActivePlan(Guid Id, string Name);
internal sealed record ActiveProcedure(Guid Id, int Duration, decimal BasePrice, int BufferBefore, int BufferAfter);
internal sealed record Placement(ActiveProcedure Procedure, Dentist Dentist, ActivePlan? Plan);
