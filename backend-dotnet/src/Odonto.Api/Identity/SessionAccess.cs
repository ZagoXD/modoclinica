using System.Security.Cryptography;
using System.Text;
using Dapper;
using Npgsql;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Identity;

internal sealed class SessionAccess(NpgsqlDataSource dataSource, TimeProvider clock, IWebHostEnvironment environment,
    IConfiguration configuration)
{
    private const string LocalCookie = "odonto_session";
    private const string SecureCookie = "__Host-odonto_session";
    internal static readonly TimeSpan AbsoluteLifetime = TimeSpan.FromHours(8);
    internal static readonly TimeSpan InactivityTimeout = TimeSpan.FromMinutes(30);
    internal static readonly TimeSpan RememberedLifetime = TimeSpan.FromDays(7);
    internal static readonly TimeSpan RememberedInactivity = TimeSpan.FromHours(24);

    internal static string NewToken() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));

    internal static string Hash(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    internal static string CookieName(IHostEnvironment environment) =>
        environment.IsDevelopment() ? LocalCookie : SecureCookie;

    internal static string? RequestToken(HttpContext http, IHostEnvironment environment) =>
        http.Request.Cookies[CookieName(environment)];

    internal async Task<Actor> RequireAsync(HttpContext http)
    {
        var token = RequestToken(http, environment);
        if (token is null || token.Length != 64)
        {
            throw ApiException.Unauthorized();
        }

        var now = clock.GetUtcNow();
        await using var connection = await dataSource.OpenConnectionAsync(http.RequestAborted);
        return await connection.QuerySingleOrDefaultAsync<Actor>(new CommandDefinition("""
            UPDATE odonto.sessions s
            SET last_seen_at = GREATEST(s.last_seen_at, @now)
            FROM odonto.users u
            LEFT JOIN odonto.clinics c ON c.id = u.clinic_id
            WHERE u.id = s.user_id AND s.token_hash = @hash
              AND s.expires_at > @now AND s.last_seen_at > CASE WHEN s.remember THEN @rememberedSince ELSE @idleSince END
              AND u.active
              AND (NOT @requireMfa OR s.mfa_verified)
              AND (u.clinic_id IS NULL OR c.state = 'active')
            RETURNING u.id, u.clinic_id AS "ClinicId", u.dentist_id AS "DentistId", u.role,
                      u.notes_access AS "NotesAccess"
            """, new
        {
            hash = Hash(token),
            now,
            idleSince = now - InactivityTimeout,
            rememberedSince = now - RememberedInactivity,
            requireMfa = IdentityEndpoints.RequiresMfaForAll(configuration)
        },
            cancellationToken: http.RequestAborted)) ?? throw ApiException.Unauthorized();
    }
}
