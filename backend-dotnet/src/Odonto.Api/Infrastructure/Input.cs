using System.Net.Mail;

namespace Odonto.Api.Infrastructure;

internal static class Input
{
    internal static string Required(string? value, string field, int max)
    {
        value = value?.Trim();
        return string.IsNullOrEmpty(value) || value.Length > max
            ? throw ApiException.Invalid("invalid_" + field, $"Informe um valor válido para {field}.")
            : value;
    }

    internal static string? Optional(string? value, string field, int max) =>
        string.IsNullOrWhiteSpace(value) ? null : Required(value, field, max);

    internal static string Email(string? value)
    {
        var email = Required(value, "email", 254).ToLowerInvariant();
        if (!MailAddress.TryCreate(email, out var parsed) || parsed.Address != email)
        {
            throw ApiException.Invalid("invalid_email", "Informe um e-mail válido.");
        }

        return email;
    }
}
