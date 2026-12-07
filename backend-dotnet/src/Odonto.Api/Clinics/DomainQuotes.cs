using Dapper;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static class DomainQuotes
{
    private const string Columns = """
        id, version, hostname, operation, registrar, period_months AS "PeriodMonths", amount_cents AS "AmountCents",
        state, expires_at AS "ExpiresAt", accepted_at AS "AcceptedAt", settled_at AS "SettledAt",
        settlement_reference AS "SettlementReference"
        """;

    internal static void Map(RouteGroupBuilder api)
    {
        const string clinic = "/clinic/site/quotes";
        api.MapGet(clinic, List).Produces<DomainQuoteView[]>();
        api.MapPost(clinic + "/{quoteId:guid}/accept", Accept).Produces<DomainQuoteView>();
        const string operation = "/operations/clinics/{clinicId:guid}/site/quotes";
        api.MapPost(operation, Offer).Produces<DomainQuoteView>();
        api.MapPost(operation + "/{quoteId:guid}/settlement", Settle).Produces<DomainQuoteView>();
        api.MapDelete(operation + "/{quoteId:guid}", Withdraw).Produces<DomainQuoteView>();
    }

    private static Task<DomainQuoteView[]> List(HttpContext http, ClinicData data, TimeProvider clock) =>
        data.Read(http, async (db, actor, clinicId) =>
        {
            actor.RequireRole("admin");
            var quotes = await db.QueryAsync<Quote>("SELECT " + Columns + """
                 FROM odonto.domain_quotes WHERE clinic_id=@clinicId ORDER BY version DESC LIMIT 50
                """, new { clinicId });
            var now = clock.GetUtcNow();
            return quotes.Select(quote => View(quote, now)).ToArray();
        });

    private static async Task<DomainQuoteView> Offer(
        Guid clinicId, DomainQuoteInput input, HttpContext http, SessionAccess access, NpgsqlDataSource database, TimeProvider clock)
    {
        var actor = await Operator(http, access);
        var host = ClinicSites.Hostname(input.Hostname);
        var registrar = Input.Required(input.Registrar, "registrar", 120);
        if (input.Id == Guid.Empty || input.AmountCents <= 0 || input.PeriodMonths is < 1 or > 120 ||
            input.Operation is not ("registration" or "renewal"))
        {
            throw ApiException.Invalid("invalid_domain_quote", "Informe o período, o valor e o tipo de cotação.");
        }

        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        await RequireQuoteEligible(db, tx, clinicId, allowCouponQuote: true);
        var now = clock.GetUtcNow();
        var existing = await Find(db, tx, clinicId, input.Id);
        if (existing is not null)
        {
            if ((existing.Hostname, existing.Operation, existing.Registrar, existing.PeriodMonths, existing.AmountCents) !=
                (host, input.Operation, registrar, input.PeriodMonths, input.AmountCents))
            {
                throw ApiException.Conflict("domain_quote_snapshot_mismatch", "Esta referência já identifica outra cotação.");
            }

            return View(existing, now);
        }

        await RequireBinding(db, tx, clinicId, host, input.Operation);

        if (await db.QuerySingleAsync<bool>("""
            SELECT EXISTS (SELECT 1 FROM odonto.domain_quotes WHERE clinic_id=@clinicId AND state='accepted')
            """, new { clinicId }, tx))
        {
            throw ApiException.Conflict("domain_quote_in_progress", "Concilie ou retire a cotação aceita antes de criar outra.");
        }

        await db.ExecuteAsync("""
            UPDATE odonto.domain_quotes SET state='superseded' WHERE clinic_id=@clinicId AND state='offered'
            """, new { clinicId }, tx);
        var result = await db.QuerySingleOrDefaultAsync<Quote>("""
            INSERT INTO odonto.domain_quotes
                (id, clinic_id, version, hostname, operation, registrar, period_months, amount_cents, state, offered_at, expires_at, offered_by)
            SELECT @Id, @clinicId, COALESCE(MAX(version), 0) + 1, @host, @Operation, @registrar, @PeriodMonths, @AmountCents,
                'offered', @now, @expires, @actorId FROM odonto.domain_quotes WHERE clinic_id=@clinicId
            ON CONFLICT (id) DO NOTHING
            RETURNING
            """ + " " + Columns, new
        {
            input.Id,
            clinicId,
            host,
            input.Operation,
            registrar,
            input.PeriodMonths,
            input.AmountCents,
            now,
            expires = now.AddDays(7),
            actorId = actor.Id
        }, tx) ?? throw ApiException.Conflict("domain_quote_snapshot_mismatch", "Use uma referência exclusiva para a cotação.");
        await Audit.AddAsync(db, tx, actor, "site.domain_quote.offered", result.Id, clinicId);
        await tx.CommitAsync(http.RequestAborted);
        return View(result, now);
    }

    private static Task<DomainQuoteView> Accept(
        Guid quoteId, DomainQuoteAcceptance input, HttpContext http, ClinicData data, TimeProvider clock) =>
        data.Write(http, ["admin"], async (db, tx, actor, clinicId, _) =>
        {
            await RequireQuoteEligible(db, tx, clinicId);
            var now = clock.GetUtcNow();
            var current = await RequiredQuote(db, tx, clinicId, quoteId);
            if (current.Version != input.Version)
            {
                throw QuoteUnavailable();
            }

            if (current.State is "accepted" or "settled")
            {
                return View(current, now);
            }

            if (current.State != "offered" || current.ExpiresAt <= now.UtcDateTime)
            {
                throw QuoteUnavailable();
            }

            await RequireBinding(db, tx, clinicId, current.Hostname, current.Operation);
            var result = await db.QuerySingleAsync<Quote>("""
                UPDATE odonto.domain_quotes SET state='accepted',accepted_by=@actorId,accepted_at=@now
                WHERE id=@quoteId AND clinic_id=@clinicId RETURNING
                """ + " " + Columns, new { actorId = actor.Id, now, quoteId, clinicId }, tx);
            await Audit.AddAsync(db, tx, actor, "site.domain_quote.accepted", result.Id, clinicId);
            return View(result, now);
        });

    private static async Task<DomainQuoteView> Settle(
        Guid clinicId, Guid quoteId, DomainQuoteSettlement input, HttpContext http, SessionAccess access,
        NpgsqlDataSource database, TimeProvider clock)
    {
        var actor = await Operator(http, access);
        var reference = Input.Required(input.Reference, "referência de conciliação", 120);
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        await RequireQuoteEligible(db, tx, clinicId);
        var current = await RequiredQuote(db, tx, clinicId, quoteId);
        var now = clock.GetUtcNow();
        if (current.AmountCents != input.AmountCents)
        {
            throw ApiException.Conflict("domain_quote_amount_mismatch", "O valor conciliado diverge do aceite.");
        }

        if (current.State == "settled" && current.SettlementReference == reference)
        {
            return View(current, now);
        }

        if (current.State != "accepted")
        {
            throw QuoteUnavailable();
        }

        await RequireBinding(db, tx, clinicId, current.Hostname, current.Operation);
        Quote result;
        try
        {
            result = await db.QuerySingleAsync<Quote>("""
                UPDATE odonto.domain_quotes SET state='settled',settled_by=@actorId,settled_at=@now,settlement_reference=@reference
                WHERE id=@quoteId AND clinic_id=@clinicId RETURNING
                """ + " " + Columns, new { actorId = actor.Id, now, reference, quoteId, clinicId }, tx);
        }
        catch (PostgresException error) when (error.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw ApiException.Conflict("domain_payment_reference_in_use", "A referência já está conciliada.");
        }

        await Audit.AddAsync(db, tx, actor, "site.domain_quote.settled", result.Id, clinicId);
        await tx.CommitAsync(http.RequestAborted);
        return View(result, now);
    }

    private static async Task<DomainQuoteView> Withdraw(
        Guid clinicId, Guid quoteId, HttpContext http, SessionAccess access, NpgsqlDataSource database, TimeProvider clock)
    {
        var actor = await Operator(http, access);
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        await BillingEndpoints.Get(db, clinicId, tx, locked: true);
        var current = await RequiredQuote(db, tx, clinicId, quoteId);
        var now = clock.GetUtcNow();
        if (current.State == "withdrawn")
        {
            return View(current, now);
        }

        if (current.State is not ("offered" or "accepted"))
        {
            throw QuoteUnavailable();
        }

        var result = await db.QuerySingleAsync<Quote>("""
            UPDATE odonto.domain_quotes SET state='withdrawn' WHERE id=@quoteId AND clinic_id=@clinicId RETURNING
            """ + " " + Columns, new { quoteId, clinicId }, tx);
        await Audit.AddAsync(db, tx, actor, "site.domain_quote.withdrawn", result.Id, clinicId);
        await tx.CommitAsync(http.RequestAborted);
        return View(result, now);
    }

    private static async Task RequireQuoteEligible(
        NpgsqlConnection db, NpgsqlTransaction tx, Guid clinicId, bool allowCouponQuote = false)
    {
        if (!allowCouponQuote)
        {
            await BillingEndpoints.RequirePaidAction(db, tx, clinicId);
        }

        var subscription = await BillingEndpoints.Get(db, clinicId, tx, locked: true);
        if (subscription.IsDemonstration && !BillingEndpoints.RequiresPaidUpgrade(subscription))
        {
            throw ApiException.Conflict("demonstration_billing_disabled", "A clínica de demonstração não gera cobrança.");
        }
    }

    private static async Task RequireBinding(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinicId, string host, string operation)
    {
        var boundClinic = await db.QuerySingleOrDefaultAsync<Guid?>(
            "SELECT clinic_id FROM odonto.clinic_sites WHERE hostname=@host", new { host }, tx);
        if (operation == "renewal" ? boundClinic != clinicId : boundClinic is not null)
        {
            throw ApiException.Conflict("domain_quote_binding_conflict", "Confira o vínculo antes de continuar com a cotação.");
        }
    }

    private static async Task<Actor> Operator(HttpContext http, SessionAccess access)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("operator");
        return actor;
    }

    private static async Task<Quote> RequiredQuote(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinicId, Guid id) =>
        await Find(db, tx, clinicId, id) ?? throw ApiException.NotFound();

    private static Task<Quote?> Find(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinicId, Guid id) =>
        db.QuerySingleOrDefaultAsync<Quote>("SELECT " + Columns + """
             FROM odonto.domain_quotes WHERE id=@id AND clinic_id=@clinicId
            """, new { id, clinicId }, tx);

    private static ApiException QuoteUnavailable() =>
        ApiException.Conflict("domain_quote_unavailable", "A versão da cotação não está disponível para esta operação.");

    private static DomainQuoteView View(Quote quote, DateTimeOffset now) => new(
        quote.Id, quote.Version, quote.Hostname, quote.Operation, quote.Registrar, quote.PeriodMonths,
        quote.AmountCents, "BRL", quote.State == "offered" && quote.ExpiresAt <= now.UtcDateTime ? "expired" : quote.State,
        quote.ExpiresAt, quote.AcceptedAt, quote.SettledAt);

    private sealed record Quote(Guid Id, int Version, string Hostname, string Operation, string Registrar, int PeriodMonths,
        int AmountCents, string State, DateTime ExpiresAt, DateTime? AcceptedAt, DateTime? SettledAt, string? SettlementReference);
}

internal sealed record DomainQuoteInput(Guid Id, string? Hostname, string? Operation, string? Registrar, int PeriodMonths, int AmountCents);
internal sealed record DomainQuoteAcceptance(int Version);
internal sealed record DomainQuoteSettlement(string? Reference, int AmountCents);
internal sealed record DomainQuoteView(Guid Id, int Version, string Hostname, string Operation, string Registrar, int PeriodMonths,
    int AmountCents, string Currency, string State, DateTime ExpiresAt, DateTime? AcceptedAt, DateTime? SettledAt);
