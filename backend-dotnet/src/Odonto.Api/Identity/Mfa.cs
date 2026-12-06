using System.Security.Cryptography;
using Dapper;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Identity;

internal sealed class Mfa(IDataProtectionProvider protection)
{
    private readonly IDataProtector protector = protection.CreateProtector("odonto.totp.v1");

    internal async Task<MfaChallenge> Begin(
        NpgsqlConnection connection, NpgsqlTransaction transaction,
        Guid userId, string email, bool alreadyEnrolled, DateTimeOffset now, bool remember)
    {
        var token = SessionAccess.NewToken();
        var key = alreadyEnrolled ? null : RandomNumberGenerator.GetBytes(20);
        await connection.ExecuteAsync("""
            INSERT INTO odonto.mfa_challenges (user_id, token_hash, enrollment_secret, expires_at, remember)
            VALUES (@userId, @tokenHash, @secret, @expires, @remember)
            ON CONFLICT (user_id) DO UPDATE
              SET token_hash = excluded.token_hash, enrollment_secret = excluded.enrollment_secret,
                  expires_at = excluded.expires_at, remember = excluded.remember
            """, new
        {
            userId,
            tokenHash = SessionAccess.Hash(token),
            remember,
            expires = now.AddMinutes(5),
            secret = key is null ? null : protector.Protect(Convert.ToHexString(key))
        }, transaction);
        var base32 = key is null ? null : Authenticator.Base32(key);
        var issuer = Uri.EscapeDataString("Modo Clínica");
        return new MfaChallenge(token, key is not null, base32, base32 is null ? null
            : $"otpauth://totp/{issuer}:{Uri.EscapeDataString(email)}?secret={base32}&issuer={issuer}");
    }

    internal static void Map(RouteGroupBuilder api)
    {
        api.MapPost("/auth/mfa/verify", Verify).RequireRateLimiting("identity")
            .Produces<MfaCompleted>().ProducesProblem(StatusCodes.Status401Unauthorized);
    }

    private static async Task<IResult> Verify(
        MfaInput input, Mfa mfa, NpgsqlDataSource database, TimeProvider clock,
        HttpContext http, IWebHostEnvironment environment)
    {
        if (input.Challenge is not { Length: 64 } || input.Code is not { Length: >= 6 and <= 32 })
        {
            throw InvalidChallenge();
        }

        var hash = SessionAccess.Hash(input.Challenge);
        var now = clock.GetUtcNow();
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var transaction = await db.BeginTransactionAsync(http.RequestAborted);
        var user = await db.QuerySingleOrDefaultAsync<MfaUser>("""
            SELECT u.id, u.clinic_id AS "ClinicId", u.role, u.totp_secret AS "Secret",
                   u.totp_last_step AS "LastStep"
            FROM odonto.users u JOIN odonto.mfa_challenges m ON m.user_id = u.id
            WHERE m.token_hash = @hash AND m.expires_at > @now AND u.active
              AND (u.clinic_id IS NULL OR EXISTS
                   (SELECT 1 FROM odonto.clinics c WHERE c.id = u.clinic_id AND c.state = 'active'))
            FOR UPDATE OF u
            """, new { hash, now }, transaction);
        if (user is null)
        {
            throw InvalidChallenge();
        }

        var pending = await db.QuerySingleOrDefaultAsync<Pending>("""
            SELECT enrollment_secret AS "Secret", remember FROM odonto.mfa_challenges
            WHERE token_hash = @hash AND user_id = @id AND expires_at > @now
            """, new { hash, now, user.Id }, transaction);
        if (pending is null)
        {
            throw InvalidChallenge();
        }

        var secret = user.Secret ?? pending.Secret ?? throw InvalidChallenge();
        var key = Convert.FromHexString(mfa.protector.Unprotect(secret));
        var step = Authenticator.Verify(key, input.Code, now, user.LastStep);
        var usedRecovery = false;
        if (step is null && user.Secret is not null && input.Code.Length == 32)
        {
            usedRecovery = await db.ExecuteAsync("""
                DELETE FROM odonto.mfa_recovery_codes WHERE user_id = @id AND code_hash = @code
                """, new { user.Id, code = SessionAccess.Hash(input.Code.Trim().ToUpperInvariant()) },
                transaction) == 1;
        }

        if (step is null && !usedRecovery)
        {
            throw InvalidChallenge();
        }

        await db.ExecuteAsync("""
            UPDATE odonto.users SET totp_secret = @secret, totp_last_step = coalesce(@step, totp_last_step)
            WHERE id = @id;
            DELETE FROM odonto.mfa_challenges WHERE user_id = @id;
            """, new { user.Id, secret, step }, transaction);

        string[] recovery = [];
        if (user.Secret is null)
        {
            recovery = Enumerable.Range(0, 8)
                .Select(_ => Convert.ToHexString(RandomNumberGenerator.GetBytes(16))).ToArray();
            await db.ExecuteAsync("""
                INSERT INTO odonto.mfa_recovery_codes (user_id, code_hash) VALUES (@Id, @Hash)
                """, recovery.Select(code => new { user.Id, Hash = SessionAccess.Hash(code) }),
                transaction);
        }

        await IdentityEndpoints.IssueSession(http, db, transaction, user.Id, now, environment, mfaVerified: true, remember: pending.Remember);
        await Audit.AddAsync(db, transaction, new Actor(user.Id, user.ClinicId, null, user.Role, false),
            usedRecovery ? "auth.mfa.recovery" : "auth.mfa.verified");
        await transaction.CommitAsync(http.RequestAborted);
        return TypedResults.Ok(new MfaCompleted(recovery));
    }

    private static ApiException InvalidChallenge() =>
        new(401, "invalid_mfa", "Não foi possível confirmar o segundo fator.");

    private sealed record MfaUser(Guid Id, Guid? ClinicId, string Role, string? Secret, long? LastStep);
    private sealed record Pending(string? Secret, bool Remember);
}

internal sealed record MfaInput(string? Challenge, string? Code);
internal sealed record MfaChallenge(string Challenge, bool Enrollment, string? Secret, string? Uri);
internal sealed record MfaCompleted(string[] RecoveryCodes);
