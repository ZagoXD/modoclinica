using System.Security.Cryptography;
using System.Text;
using Dapper;
using Npgsql;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Identity;

internal sealed class SessionAccess(NpgsqlDataSource dataSource, TimeProvider clock)
{
    internal const string Cookie = "odonto_session";

    internal static string NewToken() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));

    internal static string Hash(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    internal async Task<Actor> RequireAsync(HttpContext http)
    {
        var token = http.Request.Cookies[Cookie];
        if (token is null || token.Length != 64)
        {
            throw ApiException.Unauthorized();
        }

        await using var connection = await dataSource.OpenConnectionAsync(http.RequestAborted);
        return await connection.QuerySingleOrDefaultAsync<Actor>(new CommandDefinition("""
            SELECT u.id, u.clinic_id AS "ClinicId", u.dentist_id AS "DentistId", u.role,
                   u.notes_access AS "NotesAccess"
            FROM odonto.sessions s
            JOIN odonto.users u ON u.id = s.user_id
            LEFT JOIN odonto.clinics c ON c.id = u.clinic_id
            WHERE s.token_hash = @hash AND s.expires_at > @now AND u.active
              AND (u.clinic_id IS NULL OR c.state = 'active')
            """, new { hash = Hash(token), now = clock.GetUtcNow() },
            cancellationToken: http.RequestAborted)) ?? throw ApiException.Unauthorized();
    }
}
