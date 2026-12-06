using Dapper;
using Microsoft.AspNetCore.Identity;
using Npgsql;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Identity;

internal static class IdentityEndpoints
{
    internal static void MapIdentity(this RouteGroupBuilder api)
    {
        var auth = api.MapGroup("/auth");
        auth.MapPost("/login", Login).Produces(StatusCodes.Status204NoContent).Produces<MfaChallenge>(202)
            .ProducesProblem(StatusCodes.Status401Unauthorized).RequireRateLimiting("identity");
        auth.MapPost("/refresh", Refresh).Produces(StatusCodes.Status204NoContent);
        auth.MapPost("/logout", Logout).Produces(StatusCodes.Status204NoContent);
        auth.MapGet("/me", async (HttpContext http, SessionAccess access) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            return TypedResults.Ok(await access.RequireAsync(http));
        });
    }

    private static async Task<IResult> Login(
        LoginInput input, HttpContext http, NpgsqlDataSource dataSource, TimeProvider clock,
        IPasswordHasher<string> hasher, IWebHostEnvironment environment, Mfa mfa, IConfiguration configuration)
    {
        var email = input.Email?.Trim().ToLowerInvariant() ?? "";
        var password = input.Password ?? "";
        if (email.Length is < 3 or > 254 || password.Length is < 1 or > 256)
        {
            throw InvalidCredentials();
        }

        await using var connection = await dataSource.OpenConnectionAsync(http.RequestAborted);
        await using var transaction = await connection.BeginTransactionAsync(http.RequestAborted);
        var account = await connection.QuerySingleOrDefaultAsync<LoginAccount>("""
            SELECT u.id, u.clinic_id AS "ClinicId", u.role, u.password_hash AS "PasswordHash",
                   u.totp_secret IS NOT NULL AS "HasMfa",
                   u.active AND (u.clinic_id IS NULL OR c.state = 'active') AS active
            FROM odonto.users u
            LEFT JOIN odonto.clinics c ON c.id = u.clinic_id
            WHERE u.email = @email
            FOR UPDATE OF u
            """, new { email }, transaction);

        var verified = hasher.VerifyHashedPassword(email, account?.PasswordHash ?? DummyHash, password);
        if (account is null || !account.Active || verified == PasswordVerificationResult.Failed)
        {
            throw InvalidCredentials();
        }

        if (RequiresMfa(account.Role, configuration))
        {
            var challenge = await mfa.Begin(connection, transaction, account.Id, email, account.HasMfa,
                clock.GetUtcNow());
            await transaction.CommitAsync(http.RequestAborted);
            http.Response.Headers.CacheControl = "no-store";
            return TypedResults.Json(challenge, statusCode: StatusCodes.Status202Accepted);
        }

        await IssueSession(http, connection, transaction, account.Id, clock.GetUtcNow(), environment);
        await Audit.AddAsync(connection, transaction,
            new Actor(account.Id, account.ClinicId, null, account.Role, false), "auth.login");
        await transaction.CommitAsync(http.RequestAborted);
        return TypedResults.NoContent();
    }

    internal static bool RequiresMfa(string role, IConfiguration configuration) =>
        role is "admin" or "operator" &&
        !(configuration["App:PublicOrigin"] == "https://dev.modoclinica.com" &&
            configuration.GetValue("App:PasswordOnlySyntheticDev", false));

    private static async Task<IResult> Refresh(
        HttpContext http, SessionAccess access, NpgsqlDataSource dataSource, TimeProvider clock,
        IWebHostEnvironment environment)
    {
        var actor = await access.RequireAsync(http);
        var now = clock.GetUtcNow();
        await using var connection = await dataSource.OpenConnectionAsync(http.RequestAborted);
        await using var transaction = await connection.BeginTransactionAsync(http.RequestAborted);
        var active = await connection.QuerySingleAsync<bool>(
            "SELECT active FROM odonto.users WHERE id = @id FOR UPDATE", new { actor.Id }, transaction);
        if (!active)
        {
            throw ApiException.Unauthorized();
        }

        var expires = await connection.QuerySingleOrDefaultAsync<DateTime?>("""
            DELETE FROM odonto.sessions
            WHERE token_hash = @hash AND user_id = @id AND expires_at > @now
            RETURNING expires_at
            """, new { hash = SessionAccess.Hash(SessionAccess.RequestToken(http, environment)!), actor.Id, now },
            transaction);
        if (expires is null)
        {
            throw ApiException.Unauthorized();
        }

        await IssueSession(http, connection, transaction, actor.Id, now, environment,
            new DateTimeOffset(expires.Value, TimeSpan.Zero));
        await transaction.CommitAsync(http.RequestAborted);
        return TypedResults.NoContent();
    }

    private static async Task<IResult> Logout(
        HttpContext http, NpgsqlDataSource dataSource, IWebHostEnvironment environment)
    {
        var token = SessionAccess.RequestToken(http, environment);
        if (token is { Length: 64 })
        {
            await using var connection = await dataSource.OpenConnectionAsync(http.RequestAborted);
            await connection.ExecuteAsync("DELETE FROM odonto.sessions WHERE token_hash = @hash",
                new { hash = SessionAccess.Hash(token) });
        }

        http.Response.Cookies.Delete(SessionAccess.CookieName(environment), SessionCookie(environment));
        return TypedResults.NoContent();
    }

    internal static async Task IssueSession(
        HttpContext http, NpgsqlConnection connection, NpgsqlTransaction transaction,
        Guid userId, DateTimeOffset now, IWebHostEnvironment environment, DateTimeOffset? absoluteExpiry = null)
    {
        var token = SessionAccess.NewToken();
        var expires = absoluteExpiry ?? now + SessionAccess.AbsoluteLifetime;
        var previousToken = SessionAccess.RequestToken(http, environment);
        var previousHash = previousToken is { Length: 64 } ? SessionAccess.Hash(previousToken) : null;
        await connection.ExecuteAsync("""
            DELETE FROM odonto.sessions WHERE token_hash = @previousHash;
            INSERT INTO odonto.sessions (token_hash, user_id, expires_at, created_at, last_seen_at)
            VALUES (@hash, @userId, @expires, @now, @now)
            """, new { previousHash, hash = SessionAccess.Hash(token), userId, expires, now }, transaction);
        var options = SessionCookie(environment);
        options.Expires = expires;
        http.Response.Cookies.Append(SessionAccess.CookieName(environment), token, options);
        http.Response.Headers.CacheControl = "no-store";
    }

    internal static CookieOptions SessionCookie(IWebHostEnvironment environment) => new()
    {
        HttpOnly = true,
        Secure = !environment.IsDevelopment(),
        SameSite = SameSiteMode.Strict,
        Path = "/",
        IsEssential = true
    };

    private static ApiException InvalidCredentials() =>
        new(401, "invalid_credentials", "Não foi possível entrar com esses dados.");

    private static readonly string DummyHash =
        new PasswordHasher<string>().HashPassword("missing", SessionAccess.NewToken());

    private sealed record LoginAccount(Guid Id, Guid? ClinicId, string Role, string? PasswordHash,
        bool HasMfa, bool Active);
}

internal sealed record LoginInput(string? Email, string? Password);
