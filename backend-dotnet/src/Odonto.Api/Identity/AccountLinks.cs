using Dapper;
using Microsoft.AspNetCore.Identity;
using Npgsql;
using Odonto.Api.Infrastructure;
using Odonto.Api.Messaging;

namespace Odonto.Api.Identity;

internal sealed class AccountLinks(MailOutbox mail, IConfiguration config)
{
    internal async Task Issue(
        NpgsqlConnection connection, NpgsqlTransaction transaction,
        Guid userId, string email, string purpose, DateTimeOffset now)
    {
        var token = SessionAccess.NewToken();
        var isReset = purpose == "reset";
        var expires = isReset ? now.AddMinutes(30) : now.AddHours(48);
        await connection.ExecuteAsync("""
            INSERT INTO odonto.account_links (token_hash, user_id, purpose, expires_at, created_at)
            VALUES (@hash, @userId, @purpose, @expires, @now)
            ON CONFLICT (user_id, purpose) DO UPDATE
            SET token_hash = excluded.token_hash, expires_at = excluded.expires_at,
                created_at = excluded.created_at
            """, new { hash = SessionAccess.Hash(token), userId, purpose, expires, now }, transaction);
        var origin = config["App:PublicOrigin"] ?? throw new InvalidOperationException("Configure App:PublicOrigin.");
        var route = isReset ? "/redefinir-senha" : "/aceitar-convite";
        var link = new Uri(new Uri(origin), $"{route}#token={token}");
        await mail.Enqueue(connection, transaction, email,
            isReset ? "Modo Clínica: redefina sua senha" : "Convite para a Modo Clínica",
            $"Acesse {link} para continuar. Se não solicitou esta ação, ignore esta mensagem.",
            now, expires);
    }
}

internal static class AccountLinkEndpoints
{
    private static readonly HashSet<string> PasswordContextWords =
    [
        "modoclinica", "modoclínica", "odontomais", "gustavodev",
        "administrador", "recepcao", "recepção", "dentista", "operador",
        "modoclinicaadmin", "modoclínicaadmin"
    ];

    internal static void MapAccountLinks(this RouteGroupBuilder api)
    {
        var auth = api.MapGroup("/auth");
        auth.MapPost("/recover", Recover).Produces(StatusCodes.Status202Accepted)
            .RequireRateLimiting("identity");
        auth.MapPost("/reset", (SetPasswordInput input, HttpContext http, NpgsqlDataSource database,
            IPasswordHasher<string> hasher, MailOutbox mail, TimeProvider clock) =>
            Consume(input, "reset", http, database, hasher, mail, clock)).RequireRateLimiting("identity");
        auth.MapPost("/accept-invite", (SetPasswordInput input, HttpContext http, NpgsqlDataSource database,
            IPasswordHasher<string> hasher, MailOutbox mail, TimeProvider clock) =>
            Consume(input, "invite", http, database, hasher, mail, clock)).RequireRateLimiting("identity");
    }

    private static async Task<IResult> Recover(
        RecoverInput input, NpgsqlDataSource database, TimeProvider clock, HttpContext http)
    {
        var email = input.Email?.Trim().ToLowerInvariant() ?? "";
        if (email.Length is < 3 or > 254)
        {
            return TypedResults.StatusCode(StatusCodes.Status202Accepted);
        }

        // Queue the same request shape for any email. The worker resolves eligibility.
        await using var connection = await database.OpenConnectionAsync(http.RequestAborted);
        await connection.ExecuteAsync("""
            INSERT INTO odonto.recovery_requests (id, email, requested_at) VALUES (@id, @email, @now)
            ON CONFLICT (email) DO UPDATE
            SET id = excluded.id, requested_at = excluded.requested_at
            WHERE odonto.recovery_requests.requested_at <= excluded.requested_at - interval '1 hour'
            """, new { id = Guid.NewGuid(), email, now = clock.GetUtcNow() });
        return TypedResults.StatusCode(StatusCodes.Status202Accepted);
    }

    private static async Task<IResult> Consume(
        SetPasswordInput input, string purpose, HttpContext http, NpgsqlDataSource database,
        IPasswordHasher<string> hasher, MailOutbox mail, TimeProvider clock)
    {
        if (input.Token is not { Length: 64 } || !input.Token.All(Uri.IsHexDigit))
        {
            throw InvalidLink();
        }

        var password = ValidateNewPassword(input.Password, input.Confirmation);

        var hash = SessionAccess.Hash(input.Token);
        var now = clock.GetUtcNow();
        await using var connection = await database.OpenConnectionAsync(http.RequestAborted);
        await using var transaction = await connection.BeginTransactionAsync(http.RequestAborted);
        var user = await connection.QuerySingleOrDefaultAsync<LinkUser>("""
            SELECT u.id, u.email, u.clinic_id AS "ClinicId", u.role
            FROM odonto.account_links l JOIN odonto.users u ON u.id = l.user_id
            WHERE l.token_hash = @hash AND l.purpose = @purpose AND l.expires_at > @now AND u.active
              AND (u.clinic_id IS NULL OR EXISTS
                   (SELECT 1 FROM odonto.clinics c WHERE c.id = u.clinic_id AND c.state = 'active'))
            FOR UPDATE OF u
            """, new { hash, purpose, now }, transaction);
        if (user is null)
        {
            throw InvalidLink();
        }

        var consumed = await connection.ExecuteAsync("""
            DELETE FROM odonto.account_links WHERE token_hash = @hash AND purpose = @purpose AND expires_at > @now
            """, new { hash, purpose, now }, transaction);
        if (consumed != 1)
        {
            throw InvalidLink();
        }

        await connection.ExecuteAsync("""
            UPDATE odonto.users SET password_hash = @passwordHash WHERE id = @id;
            DELETE FROM odonto.sessions WHERE user_id = @id;
            DELETE FROM odonto.mfa_challenges WHERE user_id = @id;
            """, new { user.Id, passwordHash = hasher.HashPassword(user.Email, password) }, transaction);
        await Audit.AddAsync(connection, transaction,
            new Actor(user.Id, user.ClinicId, null, user.Role, false), $"auth.{purpose}.completed");
        if (purpose == "reset")
        {
            await mail.NotifyPasswordChange(connection, transaction, user.Email, now);
        }

        await transaction.CommitAsync(http.RequestAborted);
        return TypedResults.NoContent();
    }

    private static ApiException InvalidLink() =>
        ApiException.Invalid("invalid_link", "Link inválido ou expirado. Solicite um novo.");

    internal static string ValidateNewPassword(string? password, string? confirmation)
    {
        if (password is not { Length: >= 12 and <= 128 } ||
            !string.Equals(password, confirmation, StringComparison.Ordinal))
        {
            throw ApiException.Invalid("invalid_password", "Informe e confirme uma senha de 12 a 128 caracteres.");
        }

        var contextWord = string.Concat(password.Where(char.IsLetter)).ToLowerInvariant();
        if (PasswordContextWords.Contains(contextWord))
        {
            throw ApiException.Invalid("weak_password", "Escolha uma senha que não se baseie no nome do produto ou em um perfil.");
        }

        if (PasswordBlocklist.Contains(password))
        {
            throw ApiException.Invalid("weak_password", "Escolha uma senha que não seja comum ou conhecida por vazamentos.");
        }

        return password;
    }

    private sealed record LinkUser(Guid Id, string Email, Guid? ClinicId, string Role);
}

internal sealed record RecoverInput(string? Email);
internal sealed record SetPasswordInput(string? Token, string? Password, string? Confirmation);
