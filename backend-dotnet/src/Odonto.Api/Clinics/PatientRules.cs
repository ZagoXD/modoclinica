using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

public static class PatientRules
{
    public static string? Cpf(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var digits = new string(value.Where(char.IsAsciiDigit).ToArray());
        if (value.Any(c => !(char.IsAsciiDigit(c) || c is '.' or '-' || char.IsWhiteSpace(c))) ||
            digits.Length != 11 || digits.All(c => c == digits[0]) ||
            Digit(digits, 9) != digits[9] - '0' || Digit(digits, 10) != digits[10] - '0')
        {
            throw ApiException.Invalid("invalid_cpf", "Informe um CPF válido.");
        }

        return digits;
    }

    private static int Digit(string digits, int count)
    {
        var sum = 0;
        for (var i = 0; i < count; i++)
        {
            sum += (digits[i] - '0') * (count + 1 - i);
        }

        return (sum * 10 % 11) % 10;
    }

    public static string? Phone(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        if (value.Length > 32 || value.Any(c => !(char.IsAsciiDigit(c) ||
                                               c is '+' or '-' or '(' or ')' || char.IsWhiteSpace(c))))
        {
            throw ApiException.Invalid("invalid_phone", "Informe um telefone válido.");
        }

        var digits = new string(value.Where(char.IsAsciiDigit).ToArray());
        if (digits.Length is 12 or 13 && digits.StartsWith("55", StringComparison.Ordinal))
        {
            digits = digits[2..];
        }

        return digits.Length is 10 or 11 ? digits
            : throw ApiException.Invalid("invalid_phone", "Informe um telefone com DDD.");
    }

    public static bool IsMinor(DateOnly birthDate, DateOnly asOf) => asOf < birthDate.AddYears(18);
}
