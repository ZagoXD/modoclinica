using Dapper;
using Microsoft.AspNetCore.Identity;
using Npgsql;
using Odonto.Api.Infrastructure;
using Odonto.Api.Messaging;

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
        auth.MapPost("/change-password", ChangePassword).Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized).RequireRateLimiting("identity");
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
                clock.GetUtcNow(), input.Remember);
            await transaction.CommitAsync(http.RequestAborted);
            http.Response.Headers.CacheControl = "no-store";
            return TypedResults.Json(challenge, statusCode: StatusCodes.Status202Accepted);
        }

        await IssueSession(http, connection, transaction, account.Id, clock.GetUtcNow(), environment, remember: input.Remember);
        await Audit.AddAsync(connection, transaction,
            new Actor(account.Id, account.ClinicId, null, account.Role, false), "auth.login");
        await transaction.CommitAsync(http.RequestAborted);
        return TypedResults.NoContent();
    }

    internal static bool RequiresMfa(string role, IConfiguration configuration) =>
        RequiresMfaForAll(configuration) || (role is "admin" or "operator" && !SyntheticDevBypass(configuration));

    internal static bool RequiresMfaForAll(IConfiguration configuration) =>
        configuration.GetValue("App:RequireMfaForAll", false) && !SyntheticDevBypass(configuration);

    private static bool SyntheticDevBypass(IConfiguration configuration) =>
        configuration["App:PublicOrigin"] == "https://dev.modoclinica.com" &&
        configuration.GetValue("App:PasswordOnlySyntheticDev", false);

    private static async Task<IResult> ChangePassword(
        ChangePasswordInput input, HttpContext http, SessionAccess access, NpgsqlDataSource dataSource,
        TimeProvider clock, IPasswordHasher<string> hasher, IWebHostEnvironment environment, MailOutbox mail)
    {
        var actor = await access.RequireAsync(http);
        var newPassword = AccountLinkEndpoints.ValidateNewPassword(input.Password, input.Confirmation);
        if (input.CurrentPassword is not { Length: >= 1 and <= 256 })
        {
            throw ApiException.Invalid("invalid_current_password", "Informe a senha atual.");
        }

        var now = clock.GetUtcNow();
        var hash = SessionAccess.Hash(SessionAccess.RequestToken(http, environment)!);
        await using var db = await dataSource.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        var account = await db.QuerySingleOrDefaultAsync<PasswordAccount>("""
            SELECT u.email, u.password_hash AS "PasswordHash"
            FROM odonto.users u JOIN odonto.sessions s ON s.user_id = u.id
            WHERE u.id = @id AND u.active AND u.password_hash IS NOT NULL
              AND s.token_hash = @hash AND s.expires_at > @now
              AND s.last_seen_at > CASE WHEN s.remember THEN @rememberedSince ELSE @idleSince END
              AND (u.clinic_id IS NULL OR EXISTS (
                  SELECT 1 FROM odonto.clinics c WHERE c.id = u.clinic_id AND c.state = 'active'
              ))
            FOR UPDATE OF u, s
            """, new
        {
            actor.Id,
            hash,
            now,
            idleSince = now - SessionAccess.InactivityTimeout,
            rememberedSince = now - SessionAccess.RememberedInactivity
        }, tx);
        if (account is null)
        {
            throw ApiException.Unauthorized();
        }

        if (hasher.VerifyHashedPassword(account.Email, account.PasswordHash, input.CurrentPassword)
            == PasswordVerificationResult.Failed)
        {
            throw ApiException.Invalid("invalid_current_password", "A senha atual está incorreta.");
        }

        if (string.Equals(input.CurrentPassword, newPassword, StringComparison.Ordinal))
        {
            throw ApiException.Invalid("password_unchanged", "Escolha uma senha diferente da atual.");
        }

        await db.ExecuteAsync("""
            UPDATE odonto.users SET password_hash = @passwordHash WHERE id = @id;
            DELETE FROM odonto.sessions WHERE user_id = @id;
            DELETE FROM odonto.account_links WHERE user_id = @id;
            DELETE FROM odonto.mfa_challenges WHERE user_id = @id;
            """, new { actor.Id, passwordHash = hasher.HashPassword(account.Email, newPassword) }, tx);
        await Audit.AddAsync(db, tx, actor, "auth.password.changed");
        await mail.NotifyPasswordChange(db, tx, account.Email, now);
        await tx.CommitAsync(http.RequestAborted);
        http.Response.Cookies.Delete(SessionAccess.CookieName(environment), SessionCookie(environment));
        return TypedResults.NoContent();
    }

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

        var previous = await connection.QuerySingleOrDefaultAsync<SessionRefresh>("""
            DELETE FROM odonto.sessions
            WHERE token_hash = @hash AND user_id = @id AND expires_at > @now
            RETURNING expires_at AS "ExpiresAt", mfa_verified AS "MfaVerified", remember
            """, new { hash = SessionAccess.Hash(SessionAccess.RequestToken(http, environment)!), actor.Id, now },
            transaction);
        if (previous is null)
        {
            throw ApiException.Unauthorized();
        }

        await IssueSession(http, connection, transaction, actor.Id, now, environment,
            new DateTimeOffset(previous.ExpiresAt, TimeSpan.Zero), previous.MfaVerified, previous.Remember);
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
        Guid userId, DateTimeOffset now, IWebHostEnvironment environment, DateTimeOffset? absoluteExpiry = null,
        bool mfaVerified = false, bool remember = false)
    {
        var token = SessionAccess.NewToken();
        var expires = absoluteExpiry ?? now + (remember ? SessionAccess.RememberedLifetime : SessionAccess.AbsoluteLifetime);
        var previousToken = SessionAccess.RequestToken(http, environment);
        var previousHash = previousToken is { Length: 64 } ? SessionAccess.Hash(previousToken) : null;
        await connection.ExecuteAsync("""
            DELETE FROM odonto.sessions WHERE token_hash = @previousHash;
            INSERT INTO odonto.sessions (token_hash, user_id, expires_at, created_at, last_seen_at, mfa_verified, remember)
            VALUES (@hash, @userId, @expires, @now, @now, @mfaVerified, @remember)
            """, new { previousHash, hash = SessionAccess.Hash(token), userId, expires, now, mfaVerified, remember }, transaction);
        var options = SessionCookie(environment);
        options.Expires = remember ? expires : null;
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
    private sealed record PasswordAccount(string Email, string PasswordHash);
    private sealed record SessionRefresh(DateTime ExpiresAt, bool MfaVerified, bool Remember);
}

internal sealed record LoginInput(string? Email, string? Password, bool Remember = false);
internal sealed record ChangePasswordInput(string? CurrentPassword, string? Password, string? Confirmation);
