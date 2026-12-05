using Dapper;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Billing;

internal static class InterestEndpoints
{
    internal static void MapInterests(this RouteGroupBuilder api, bool submissionEnabled)
    {
        if (submissionEnabled)
        {
            api.MapPost("/interests", Submit).RequireRateLimiting("identity");
        }

        api.MapGet("/operations/interests", List);
    }

    private static async Task<IResult> Submit(
        InterestInput input, NpgsqlDataSource database, HttpContext http, IDataProtectionProvider keys)
    {
        var name = Input.Required(input.Name, "nome", 180);
        var clinic = Input.Required(input.Clinic, "clínica", 180);
        var email = keys.CreateProtector("odonto.interest-email.v1").Protect(Input.Email(input.Email));
        var id = Guid.NewGuid();
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await db.ExecuteAsync(new CommandDefinition("""
            INSERT INTO odonto.interests (id,name,clinic,protected_email) VALUES (@id,@name,@clinic,@email)
            """, new { id, name, clinic, email }, cancellationToken: http.RequestAborted));
        return TypedResults.Json(new { protocol = id }, statusCode: 201);
    }

    private static async Task<IEnumerable<InterestView>> List(
        SessionAccess access, NpgsqlDataSource database, HttpContext http, IDataProtectionProvider keys, int? offset)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("operator");
        http.Response.Headers.CacheControl = "no-store";
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        var rows = await db.QueryAsync<InterestRow>("""
            SELECT id,name,clinic,protected_email AS "ProtectedEmail",created_at AS "CreatedAt"
            FROM odonto.interests ORDER BY created_at DESC,id LIMIT 50 OFFSET @offset
            """, new { offset = Math.Max(0, offset ?? 0) });
        var protector = keys.CreateProtector("odonto.interest-email.v1");
        return rows.Select(row => new InterestView(row.Id, row.Name, row.Clinic,
            protector.Unprotect(row.ProtectedEmail), row.CreatedAt)).ToArray();
    }

    private sealed record InterestRow(Guid Id, string Name, string Clinic, string ProtectedEmail, DateTime CreatedAt);
}

internal sealed record InterestInput(string? Name, string? Clinic, string? Email);
internal sealed record InterestView(Guid Id, string Name, string Clinic, string Email, DateTime CreatedAt);
