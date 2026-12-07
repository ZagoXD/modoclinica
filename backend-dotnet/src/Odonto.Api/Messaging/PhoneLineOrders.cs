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
        expires_at AS "ExpiresAt",provider_reference AS "ProviderReference",quoted_number AS "QuotedNumber",
        provider_monthly_usd AS "ProviderMonthlyUsd"
        """;

    internal static void Map(RouteGroupBuilder api, bool simulationEnabled)
    {
        api.MapGet("/clinic/whatsapp/line-orders", List).Produces<IEnumerable<LineOrder>>();
        api.MapPost("/clinic/whatsapp/line-orders", Request).Produces<LineOrder>();
        api.MapPost("/clinic/whatsapp/line-orders/quote", QuoteFromTwilio).Produces<LineOrder>().RequireRateLimiting("identity");
        api.MapPost("/clinic/whatsapp/line-orders/{id:guid}/purchase", PurchaseFromClinic).Produces<LineOrder>();
        api.MapPost("/clinic/whatsapp/line-orders/{id:guid}/accept", Accept).Produces<LineOrder>();
        const string operation = "/operations/clinics/{clinicId:guid}/whatsapp/line-orders/{id:guid}";
        api.MapPost(operation + "/commercial-quote", CommercialQuote).Produces<LineOrder>();
        api.MapPost(operation + "/purchase", Purchase).Produces<LineOrder>();
        if (!simulationEnabled)
        {
            return;
        }
        api.MapPost(operation + "/quote", Quote).Produces<LineOrder>();
        api.MapPost(operation + "/provision", Provision).Produces<LineOrder>();
        api.MapPost(operation + "/reconcile", Reconcile).Produces<LineOrder>();
        api.MapDelete(operation, Release).Produces(202).Produces(204);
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
            if (order.ProviderMonthlyUsd is not null)
            {
                throw InvalidState();
            }
            if (order.OfferVersion != input.OfferVersion)
            {
                throw ApiException.Conflict("line_offer_changed", "Confirme a versão atual da cotação.");
            }
            if (order.State is "accepted" or "simulated" or "purchase_declined" or "purchase_review" or "registration_denied" or "provisioned")
            {
                return order;
            }

            var now = clock.GetUtcNow();
            RequireOffer(order, "offered", now);
            await BillingEndpoints.RequirePaidAction(db, tx, clinic);
            await db.ExecuteAsync("""
                UPDATE odonto.phone_line_orders SET state='accepted',changed_at=@now WHERE id=@id
                """, new { id, now }, tx);
            await Audit.AddAsync(db, tx, actor, "whatsapp.line.accepted", id);
            return order with { State = "accepted" };
        });

    private static Task<LineOrder> QuoteFromTwilio(LineRequest input, HttpContext http, ClinicData data,
        IConfiguration config, IHttpClientFactory clients, TimeProvider clock) =>
        data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var quote = await TwilioLineQuotes.Lookup(input.AreaCode, config, clients, http.RequestAborted);
            var now = clock.GetUtcNow();
            var expires = now.AddHours(24);
            var order = await db.QuerySingleOrDefaultAsync<LineOrder>("""
                INSERT INTO odonto.phone_line_orders (id,clinic_id,area_code,state,offer_version,quoted_number,
                    provider_monthly_usd,monthly_cents,setup_cents,expires_at,created_at,changed_at)
                VALUES (@id,@clinic,@area,'offered',1,@Number,@Monthly,@cents,0,@expires,@now,@now)
                ON CONFLICT (clinic_id) WHERE state <> 'released' DO UPDATE SET
                    area_code=excluded.area_code, state='offered', offer_version=phone_line_orders.offer_version+1,
                    quoted_number=excluded.quoted_number, provider_monthly_usd=excluded.provider_monthly_usd,
                    monthly_cents=excluded.monthly_cents, setup_cents=0, expires_at=excluded.expires_at, changed_at=excluded.changed_at
                WHERE phone_line_orders.state IN ('requested','offered','stock_unavailable')
                RETURNING
                """ + " " + Columns, new
            {
                id = Guid.NewGuid(),
                clinic,
                area = input.AreaCode,
                quote.Number,
                quote.Monthly,
                cents = decimal.ToInt32(quote.Monthly * 100),
                expires,
                now
            }, tx)
                ?? throw InvalidState();
            await Audit.AddAsync(db, tx, actor, "whatsapp.line.provider_offer", order.Id, clinic);
            return order;
        });

    private static async Task<LineOrder> PurchaseFromClinic(Guid id, LineOfferVersion input, HttpContext http,
        SessionAccess sessions, NpgsqlDataSource source, TimeProvider clock, TwilioRegulatory provider)
    {
        var actor = await sessions.RequireAsync(http);
        actor.RequireRole("admin");
        var clinic = actor.ClinicId ?? throw ApiException.Forbidden();
        return await PurchaseOrder(clinic, id, new LinePurchase(input.OfferVersion, 0, 0), actor, true, http, source, clock, provider);
    }

    private static Task<LineOrder> CommercialQuote(Guid clinicId, Guid id, LineCommercialQuote input, HttpContext http,
        SessionAccess sessions, NpgsqlDataSource source, TimeProvider clock) =>
        Operate(clinicId, id, http, sessions, source, async (db, tx, actor, order) =>
        {
            var number = Input.Required(input.Number, "número", 13);
            if (number.Length != 13 || !number.StartsWith("+55" + order.AreaCode, StringComparison.Ordinal) ||
                number.Skip(1).Any(value => !char.IsAsciiDigit(value)) ||
                input.MonthlyCents is < 1 or > 100_000 || input.SetupCents is < 0 or > 100_000)
            {
                throw ApiException.Invalid("invalid_commercial_line_quote", "Confira o número, o DDD e os valores da cotação.");
            }
            var now = clock.GetUtcNow();
            if (!CanReplaceCommercialQuote(order.State, order.ExpiresAt, now))
            {
                throw InvalidState();
            }
            var result = await db.QuerySingleAsync<LineOrder>("""
                UPDATE odonto.phone_line_orders SET state='offered',offer_version=offer_version+1,
                    monthly_cents=@MonthlyCents,setup_cents=@SetupCents,expires_at=@expires,changed_at=@now,
                    quoted_number=@number,provider_monthly_usd=NULL WHERE id=@id RETURNING
                """ + " " + Columns, new { id, input.MonthlyCents, input.SetupCents, expires = now.AddHours(24), now, number }, tx);
            await Audit.AddAsync(db, tx, actor, "whatsapp.line.commercial_offer", id, clinicId);
            return result;
        });

    internal static bool CanReplaceCommercialQuote(string state, DateTime? expiresAt, DateTimeOffset now) => state switch
    {
        "requested" or "offered" => true,
        "accepted" => expiresAt.GetValueOrDefault() <= now.UtcDateTime,
        _ => false
    };

    private static async Task<LineOrder> Purchase(Guid clinicId, Guid id, LinePurchase input, HttpContext http,
        SessionAccess sessions, NpgsqlDataSource source, TimeProvider clock, TwilioRegulatory provider)
    {
        var operatorActor = await sessions.RequireAsync(http);
        operatorActor.RequireRole("operator");
        return await PurchaseOrder(clinicId, id, input, operatorActor, false, http, source, clock, provider);
    }

    private static async Task<LineOrder> PurchaseOrder(Guid clinicId, Guid id, LinePurchase input, Actor purchaser, bool selfService,
        HttpContext http, NpgsqlDataSource source, TimeProvider clock, TwilioRegulatory provider)
    {
        var booking = await WithOrder(clinicId, id, http, purchaser, source, async (db, tx, actor, order) =>
        {
            await BillingEndpoints.RequirePaidAction(db, tx, clinicId);
            await BillingEndpoints.RequireOperational(db, tx, clinicId, clock);
            if (selfService && (await BillingEndpoints.Get(db, clinicId, tx)).IsDemonstration)
            {
                throw ApiException.Conflict("billing_upgrade_required", "Assine um plano no painel para concluir esta operação.");
            }
            if (order.State == "provisioned")
            {
                return order;
            }
            if (!provider.CanBuy(clinicId) || order.QuotedNumber is null ||
                order.OfferVersion != input.OfferVersion || selfService != (order.ProviderMonthlyUsd is not null) ||
                (!selfService && (input.MaximumMonthlyCents < order.MonthlyCents || input.MaximumSetupCents < order.SetupCents)))
            {
                throw ApiException.Conflict("line_purchase_not_authorized", "Confira a autorização, a cotação e os limites da linha.");
            }
            if (order.State == "purchase_review")
            {
                var known = await provider.FindPurchasedNumber(clinicId, id, order.QuotedNumber, http.RequestAborted);
                return known is null ? order : await Transition(db, tx, actor, clinicId, order, "provisioned", clock.GetUtcNow(), known);
            }
            var now = clock.GetUtcNow();
            RequireOffer(order, selfService ? "offered" : "accepted", now);
            _ = await LineRegulatorySubmissions.RequireApproved(db, tx, clinicId, id, provider, clock, http.RequestAborted);
            await provider.RequirePurchaseBudget(clinicId, http.RequestAborted, order.ProviderMonthlyUsd);
            await Transition(db, tx, actor, clinicId, order, "purchase_review", now, audit: "purchase_started");
            return order;
        });
        if (booking.State != (selfService ? "offered" : "accepted"))
        {
            return booking;
        }

        return await WithOrder(clinicId, id, http, purchaser, source, async (db, tx, actor, order) =>
        {
            try
            {
                await BillingEndpoints.RequirePaidAction(db, tx, clinicId);
                var approval = await LineRegulatorySubmissions.RequireApproved(db, tx, clinicId, id, provider, clock, http.RequestAborted);
                var reference = await provider.Buy(clinicId, id, booking.QuotedNumber!, approval, http.RequestAborted);
                return await Transition(db, tx, actor, clinicId, order, "provisioned", clock.GetUtcNow(), reference);
            }
            catch (Exception error) when (!http.RequestAborted.IsCancellationRequested && error is ApiException or
                System.Text.Json.JsonException or InvalidOperationException or KeyNotFoundException)
            {
                return order;
            }
        });
    }

    private static Task<LineOrder> Quote(Guid clinicId, Guid id, HttpContext http, SessionAccess sessions,
        NpgsqlDataSource source, TimeProvider clock) =>
        Operate(clinicId, id, http, sessions, source, async (db, tx, actor, order) =>
        {
            var now = clock.GetUtcNow();
            var currentOffer = order.ExpiresAt.GetValueOrDefault() > now.UtcDateTime;
            if (order.State == "offered" && currentOffer)
            {
                return order;
            }
            if (order.State is not ("requested" or "offered" or "accepted" or "stock_unavailable" or "purchase_declined") ||
                ((order.State is "accepted" or "purchase_declined") && currentOffer))
            {
                throw InvalidState();
            }

            return await Offer(db, tx, actor, clinicId, id, ReferenceMonthlyCents, now);
        });


    private static Task<LineOrder> Provision(Guid clinicId, Guid id, LineProvisioning input,
        HttpContext http, SessionAccess sessions, NpgsqlDataSource source, TimeProvider clock) =>
        Operate(clinicId, id, http, sessions, source, async (db, tx, actor, order) =>
        {
            if (order.State is "simulated" or "registration_denied")
            {
                return order;
            }

            var now = clock.GetUtcNow();
            RequireOffer(order, order.State == "purchase_declined" ? "purchase_declined" : "accepted", now);
            await BillingEndpoints.RequirePaidAction(db, tx, clinicId);
            if (!input.DocumentsApproved || order.MonthlyCents > input.MaximumMonthlyCents)
            {
                throw ApiException.Conflict("line_provisioning_not_authorized", "Confirme a documentação e o limite da linha.");
            }

            var scenario = input.Simulation ?? "success";
            if (scenario is not ("success" or "out_of_stock" or "declined" or "timeout_before_purchase" or
                "timeout_after_purchase" or "registration_denied" or "release_timeout_before" or "release_timeout_after") ||
                input.InventoryMonthlyCents is < 1 or > 1000000)
            {
                throw ApiException.Invalid("line_simulation", "Informe uma condição válida para o simulador.");
            }

            if (scenario == "out_of_stock")
            {
                return await Transition(db, tx, actor, clinicId, order, "stock_unavailable", now);
            }
            if (input.InventoryMonthlyCents is int price && price != order.MonthlyCents)
            {
                return await Offer(db, tx, actor, clinicId, id, price, now);
            }
            if (scenario == "declined")
            {
                return await Transition(db, tx, actor, clinicId, order, "purchase_declined", now);
            }

            var reference = "simulated:" + id.ToString("N");
            if (scenario != "timeout_before_purchase")
            {
                var denied = scenario is "registration_denied" or "release_timeout_before" or "release_timeout_after";
                var release = scenario switch
                {
                    "release_timeout_before" => "timeout_before_release",
                    "release_timeout_after" => "timeout_after_release",
                    _ => "normal"
                };
                await db.ExecuteAsync("""
                    INSERT INTO odonto.phone_line_simulator_purchases (order_id,reference,registration_denied,release_result)
                    VALUES (@id,@reference,@denied,@release)
                    """, new { id, reference, denied, release }, tx);
            }

            if (scenario is "timeout_before_purchase" or "timeout_after_purchase")
            {
                return await Transition(db, tx, actor, clinicId, order, "purchase_review", now);
            }

            return await RecordPurchase(db, tx, actor, clinicId, order, now);
        });

    private static Task<LineOrder> Reconcile(Guid clinicId, Guid id, HttpContext http, SessionAccess sessions,
        NpgsqlDataSource source, TimeProvider clock) =>
        Operate(clinicId, id, http, sessions, source, async (db, tx, actor, order) =>
        {
            if (order.State is "accepted" or "simulated" or "registration_denied")
            {
                return order;
            }
            if (order.State != "purchase_review")
            {
                throw InvalidState();
            }

            return await RecordPurchase(db, tx, actor, clinicId, order, clock.GetUtcNow());
        });

    private static async Task<IResult> Release(Guid clinicId, Guid id, HttpContext http,
        SessionAccess sessions, NpgsqlDataSource source, TimeProvider clock)
    {
        var result = await Operate(clinicId, id, http, sessions, source, async (db, tx, actor, order) =>
        {
            if (order.State == "released")
            {
                return order;
            }
            if (order.State == "purchase_review")
            {
                throw InvalidState();
            }

            var purchase = await FindPurchase(db, tx, id);
            var now = clock.GetUtcNow();
            if (purchase is not null && !purchase.Released)
            {
                // The next DELETE consults the fixture before another release attempt.
                var interrupted = purchase.ReleaseResult != "normal";
                var released = purchase.ReleaseResult != "timeout_before_release";
                await db.ExecuteAsync("""
                    UPDATE odonto.phone_line_simulator_purchases SET released=@released,release_result='normal'
                    WHERE order_id=@id
                    """, new { id, released }, tx);
                if (interrupted)
                {
                    return await Transition(db, tx, actor, clinicId, order, "release_pending", now);
                }
            }

            return await Transition(db, tx, actor, clinicId, order, "released", now);
        });
        return result.State == "release_pending" ? TypedResults.StatusCode(202) : TypedResults.NoContent();
    }

    private static Task<FixturePurchase?> FindPurchase(NpgsqlConnection db, NpgsqlTransaction tx, Guid id) =>
        db.QuerySingleOrDefaultAsync<FixturePurchase>("""
            SELECT reference,registration_denied AS "RegistrationDenied",release_result AS "ReleaseResult",released
            FROM odonto.phone_line_simulator_purchases WHERE order_id=@id FOR UPDATE
            """, new { id }, tx);

    private static async Task<LineOrder> RecordPurchase(NpgsqlConnection db, NpgsqlTransaction tx, Actor actor,
        Guid clinic, LineOrder order, DateTimeOffset now)
    {
        var purchase = await FindPurchase(db, tx, order.Id);
        if (purchase is null)
        {
            return await Transition(db, tx, actor, clinic, order, "accepted", now, audit: "purchase_not_found");
        }

        var state = purchase.RegistrationDenied ? "registration_denied" : "simulated";
        return await Transition(db, tx, actor, clinic, order, state, now, purchase.Reference);
    }

    private static async Task<LineOrder> Offer(NpgsqlConnection db, NpgsqlTransaction tx, Actor actor,
        Guid clinic, Guid id, int monthly, DateTimeOffset now)
    {
        var expires = now.AddHours(24);
        var offered = await db.QuerySingleAsync<LineOrder>("""
            UPDATE odonto.phone_line_orders SET state='offered',offer_version=offer_version+1,
                monthly_cents=@monthly,setup_cents=0,expires_at=@expires,changed_at=@now WHERE id=@id
            RETURNING
            """ + " " + Columns, new { id, monthly, expires, now }, tx);
        await Audit.AddAsync(db, tx, actor, "whatsapp.line.offered", id, clinic);
        return offered;
    }

    private static async Task<LineOrder> Transition(NpgsqlConnection db, NpgsqlTransaction tx, Actor actor,
        Guid clinic, LineOrder order, string state, DateTimeOffset now, string? reference = null, string? audit = null)
    {
        var providerReference = reference ?? order.ProviderReference;
        await db.ExecuteAsync("""
            UPDATE odonto.phone_line_orders SET state=@state,provider_reference=@providerReference,changed_at=@now
            WHERE id=@Id
            """, new { order.Id, state, providerReference, now }, tx);
        await Audit.AddAsync(db, tx, actor, "whatsapp.line." + (audit ?? state), order.Id, clinic);
        return order with { State = state, ProviderReference = providerReference };
    }

    private sealed record FixturePurchase(string Reference, bool RegistrationDenied, string ReleaseResult, bool Released);


    private static async Task<LineOrder> Operate(Guid clinic, Guid id, HttpContext http, SessionAccess sessions,
        NpgsqlDataSource source, Func<NpgsqlConnection, NpgsqlTransaction, Actor, LineOrder, Task<LineOrder>> action)
    {
        var actor = await sessions.RequireAsync(http);
        actor.RequireRole("operator");
        return await WithOrder(clinic, id, http, actor, source, action);
    }

    private static async Task<LineOrder> WithOrder(Guid clinic, Guid id, HttpContext http, Actor actor,
        NpgsqlDataSource source, Func<NpgsqlConnection, NpgsqlTransaction, Actor, LineOrder, Task<LineOrder>> action)
    {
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
        if (order.ExpiresAt.GetValueOrDefault() <= now.UtcDateTime)
        {
            throw ApiException.Conflict("line_offer_expired", "A cotação da linha expirou.");
        }
    }

    private static ApiException InvalidState() =>
        ApiException.Conflict("line_state_conflict", "A operação não está disponível no estado atual da linha.");
}

internal sealed record LineRequest(string? AreaCode);
internal sealed record LineOfferVersion(int OfferVersion);
internal sealed record LineProvisioning(bool DocumentsApproved, int MaximumMonthlyCents,
    int? InventoryMonthlyCents = null, string? Simulation = null);
internal sealed record LineCommercialQuote(string? Number, int MonthlyCents, int SetupCents);
internal sealed record LinePurchase(int OfferVersion, int MaximumMonthlyCents, int MaximumSetupCents);
internal sealed record LineOrder(Guid Id, string AreaCode, string State, int OfferVersion,
    int? MonthlyCents, int? SetupCents, DateTime? ExpiresAt, string? ProviderReference,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    string? QuotedNumber = null,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    decimal? ProviderMonthlyUsd = null);
