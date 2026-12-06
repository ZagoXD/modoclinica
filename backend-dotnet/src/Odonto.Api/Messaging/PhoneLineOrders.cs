using Dapper;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Messaging;

internal static class PhoneLineOrders
{
    private const int ReferenceMonthlyCents = 4900;
    private const string Columns = """
        id,area_code AS "AreaCode",state,offer_version AS "OfferVersion",
        monthly_cents AS "MonthlyCents",setup_cents AS "SetupCents",
        expires_at AS "ExpiresAt",provider_reference AS "ProviderReference"
        """;

    internal static void Map(RouteGroupBuilder api)
    {
        api.MapGet("/clinic/whatsapp/line-orders", List).Produces<IEnumerable<LineOrder>>();
        api.MapPost("/clinic/whatsapp/line-orders", Request).Produces<LineOrder>();
        api.MapPost("/clinic/whatsapp/line-orders/{id:guid}/accept", Accept).Produces<LineOrder>();
        const string operation = "/operations/clinics/{clinicId:guid}/whatsapp/line-orders/{id:guid}";
        api.MapPost(operation + "/quote", Quote).Produces<LineOrder>();
        api.MapPost(operation + "/provision", Provision).Produces<LineOrder>();
        api.MapDelete(operation, Release);
    }

    private static Task<IEnumerable<LineOrder>> List(HttpContext http, ClinicData data) =>
        data.Read(http, (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            return db.QueryAsync<LineOrder>("SELECT " + Columns +
                " FROM odonto.phone_line_orders WHERE clinic_id=@clinic ORDER BY created_at DESC,id DESC LIMIT 50", new { clinic });
        });

    private static Task<LineOrder> Request(LineRequest input, HttpContext http, ClinicData data, TimeProvider clock) =>
        data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var area = Input.Required(input.AreaCode, "ddd", 2);
            if (area.Length != 2 || area[0] == '0' || area.Any(value => !char.IsAsciiDigit(value)))
            {
                throw ApiException.Invalid("invalid_area_code", "Informe um DDD com dois algarismos.");
            }

            var now = clock.GetUtcNow();
            var id = Guid.NewGuid();
            var row = await db.QuerySingleOrDefaultAsync<LineOrder>("""
                INSERT INTO odonto.phone_line_orders (id,clinic_id,area_code,state,created_at,changed_at)
                VALUES (@id,@clinic,@area,'requested',@now,@now) ON CONFLICT DO NOTHING
                RETURNING
                """ + " " + Columns, new { id, clinic, area, now }, tx);
            if (row is null)
            {
                throw ApiException.Conflict("line_order_exists", "Já existe uma solicitação de linha aberta.");
            }

            await Audit.AddAsync(db, tx, actor, "whatsapp.line.requested", id);
            return row;
        });

    private static Task<LineOrder> Accept(Guid id, LineOfferVersion input, HttpContext http, ClinicData data, TimeProvider clock) =>
        data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var order = await Read(db, tx, clinic, id);
            if (order.OfferVersion != input.OfferVersion)
            {
                throw ApiException.Conflict("line_offer_changed", "Confirme a versão atual da cotação.");
            }
            if (order.State is "accepted" or "simulated")
            {
                return order;
            }

            var now = clock.GetUtcNow();
            RequireOffer(order, "offered", now);
            await db.ExecuteAsync("""
                UPDATE odonto.phone_line_orders SET state='accepted',changed_at=@now WHERE id=@id
                """, new { id, now }, tx);
            await Audit.AddAsync(db, tx, actor, "whatsapp.line.accepted", id);
            return order with { State = "accepted" };
        });

    private static Task<LineOrder> Quote(Guid clinicId, Guid id, HttpContext http, SessionAccess sessions,
        NpgsqlDataSource source, TimeProvider clock) =>
        Operate(clinicId, id, http, sessions, source, async (db, tx, actor, order) =>
        {
            var now = clock.GetUtcNow();
            if (order.State == "offered" && order.ExpiresAt > now.UtcDateTime)
            {
                return order;
            }
            if (order.State is not ("requested" or "offered" or "accepted") ||
                (order.State == "accepted" && order.ExpiresAt > now.UtcDateTime))
            {
                throw InvalidState();
            }

            var expires = now.AddHours(24);
            var offered = await db.QuerySingleAsync<LineOrder>("""
                UPDATE odonto.phone_line_orders SET state='offered',offer_version=offer_version+1,
                    monthly_cents=@monthly,setup_cents=0,expires_at=@expires,changed_at=@now WHERE id=@id
                RETURNING
                """ + " " + Columns, new { id, monthly = ReferenceMonthlyCents, expires, now }, tx);
            await Audit.AddAsync(db, tx, actor, "whatsapp.line.offered", id, clinicId);
            return offered;
        });

    private static Task<LineOrder> Provision(Guid clinicId, Guid id, LineProvisioning input,
        HttpContext http, SessionAccess sessions, NpgsqlDataSource source, TimeProvider clock) =>
        Operate(clinicId, id, http, sessions, source, async (db, tx, actor, order) =>
        {
            if (order.State == "simulated")
            {
                return order;
            }
            var now = clock.GetUtcNow();
            RequireOffer(order, "accepted", now);
            if (!input.DocumentsApproved || order.MonthlyCents > input.MaximumMonthlyCents)
            {
                throw ApiException.Conflict("line_provisioning_not_authorized", "Confirme a documentação e o limite da linha.");
            }

            var reference = "simulated:" + id.ToString("N");
            await db.ExecuteAsync("""
                UPDATE odonto.phone_line_orders SET state='simulated',provider_reference=@reference,changed_at=@now
                WHERE id=@id
                """, new { id, reference, now }, tx);
            await Audit.AddAsync(db, tx, actor, "whatsapp.line.simulated", id, clinicId);
            return order with { State = "simulated", ProviderReference = reference };
        });

    private static async Task<IResult> Release(Guid clinicId, Guid id, HttpContext http,
        SessionAccess sessions, NpgsqlDataSource source, TimeProvider clock)
    {
        await Operate(clinicId, id, http, sessions, source, async (db, tx, actor, order) =>
        {
            if (order.State != "released")
            {
                await db.ExecuteAsync("""
                    UPDATE odonto.phone_line_orders SET state='released',changed_at=@now WHERE id=@id
                    """, new { id, now = clock.GetUtcNow() }, tx);
                await Audit.AddAsync(db, tx, actor, "whatsapp.line.released", id, clinicId);
            }
            return order with { State = "released" };
        });
        return TypedResults.NoContent();
    }

    private static async Task<LineOrder> Operate(Guid clinic, Guid id, HttpContext http, SessionAccess sessions,
        NpgsqlDataSource source, Func<NpgsqlConnection, NpgsqlTransaction, Actor, LineOrder, Task<LineOrder>> action)
    {
        var actor = await sessions.RequireAsync(http);
        actor.RequireRole("operator");
        await using var db = await source.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        await BillingEndpoints.Get(db, clinic, tx, locked: true);
        var result = await action(db, tx, actor, await Read(db, tx, clinic, id));
        await tx.CommitAsync(http.RequestAborted);
        return result;
    }

    private static async Task<LineOrder> Read(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinic, Guid id) =>
        await db.QuerySingleOrDefaultAsync<LineOrder>("SELECT " + Columns +
            " FROM odonto.phone_line_orders WHERE clinic_id=@clinic AND id=@id FOR UPDATE",
            new { clinic, id }, tx) ?? throw ApiException.NotFound();

    private static void RequireOffer(LineOrder order, string state, DateTimeOffset now)
    {
        if (order.State != state)
        {
            throw InvalidState();
        }
        if (order.ExpiresAt <= now.UtcDateTime)
        {
            throw ApiException.Conflict("line_offer_expired", "A cotação da linha expirou.");
        }
    }

    private static ApiException InvalidState() =>
        ApiException.Conflict("line_state_conflict", "A operação não está disponível no estado atual da linha.");
}

internal sealed record LineRequest(string? AreaCode);
internal sealed record LineOfferVersion(int OfferVersion);
internal sealed record LineProvisioning(bool DocumentsApproved, int MaximumMonthlyCents);
internal sealed record LineOrder(Guid Id, string AreaCode, string State, int OfferVersion,
    int? MonthlyCents, int? SetupCents, DateTime? ExpiresAt, string? ProviderReference);
