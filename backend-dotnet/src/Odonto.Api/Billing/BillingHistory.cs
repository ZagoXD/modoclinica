using System.Text.Json.Serialization;
using Dapper;
using Npgsql;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Billing;

internal static class BillingHistory
{
    private const int PageSize = 20;

    internal static void Map(RouteGroupBuilder api) =>
        api.MapGet("/clinic/billing/history", Read);

    private static async Task<BillingHistoryPage> Read(HttpContext http, SessionAccess sessions,
        NpgsqlDataSource source, int page = 1)
    {
        var actor = await sessions.RequireAsync(http);
        actor.RequireRole("admin");
        var clinic = actor.RequireClinic();
        if (page is < 1 or > 10000)
        {
            throw ApiException.Invalid("invalid_billing_history_page", "Informe uma página válida do histórico.");
        }

        await using var db = await source.OpenConnectionAsync(http.RequestAborted);
        var entries = await db.QueryAsync<BillingHistoryEntry>(new CommandDefinition("""
            SELECT a.id AS "CheckoutId",COALESCE(p.plan,a.plan) AS plan,COALESCE(p.amount_cents,a.amount_cents) AS "AmountCents",
                   to_char(p.competence,'YYYY-MM') AS "Competence", p.approved_at AS "ApprovedAt",
                   CASE WHEN p.reference LIKE 'simulated:%' THEN 'simulator' WHEN p.reference LIKE 'mp-live:%' THEN 'mercado_pago' ELSE 'mercado_pago_test' END AS "Source",
                   CASE WHEN p.plan IS NOT NULL THEN p.site_monthly_cents ELSE a.site_monthly_cents END AS "SiteMonthlyCents"
            FROM odonto.checkout_test_payments p
            JOIN odonto.checkout_attempts a ON a.id=p.checkout_id
            WHERE a.clinic_id=@clinic
            ORDER BY p.competence DESC,p.approved_at DESC,a.id DESC
            LIMIT @limit OFFSET @offset
            """, new { clinic, limit = PageSize + 1, offset = (page - 1) * PageSize },
            cancellationToken: http.RequestAborted));
        var rows = entries.AsList();
        return new BillingHistoryPage(page, rows.Skip(PageSize).Any(), rows.Take(PageSize).ToArray());
    }
}

internal sealed record BillingHistoryPage(int Page, bool HasMore, BillingHistoryEntry[] Entries);
internal sealed record BillingHistoryEntry(Guid CheckoutId, string Plan, int AmountCents, string Competence,
    DateTime ApprovedAt, string Source,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? SiteMonthlyCents = null);
