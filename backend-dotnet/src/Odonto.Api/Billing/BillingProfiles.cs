using System.Text.Json;
using Dapper;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;
using Odonto.Api.Clinics;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Billing;

internal static class BillingProfiles
{
    private const string ProtectionScope = "odonto.billing-profile.v1";

    internal static void Map(RouteGroupBuilder api)
    {
        api.MapGet("/clinic/billing/profile", Read).Produces<BillingProfile>();
        api.MapPut("/clinic/billing/profile", Save).Produces<BillingProfile>();
    }

    private static async Task<IResult> Read(HttpContext http, SessionAccess sessions, NpgsqlDataSource source,
        IDataProtectionProvider keys)
    {
        var actor = await sessions.RequireAsync(http);
        actor.RequireRole("admin");
        var clinic = actor.RequireClinic();
        await using var db = await source.OpenConnectionAsync(http.RequestAborted);
        var stored = await db.QuerySingleOrDefaultAsync<string>(new CommandDefinition("""
            SELECT protected_profile FROM odonto.billing_profiles WHERE clinic_id=@clinic
            """, new { clinic }, cancellationToken: http.RequestAborted));
        return stored is null
            ? Results.NoContent()
            : Results.Ok(JsonSerializer.Deserialize<BillingProfile>(keys.CreateProtector(ProtectionScope).Unprotect(stored)));
    }

    private static async Task<IResult> Save(BillingProfileInput input, HttpContext http, SessionAccess sessions,
        NpgsqlDataSource source, IDataProtectionProvider keys, TimeProvider clock)
    {
        var actor = await sessions.RequireAsync(http);
        actor.RequireRole("admin");
        var clinic = actor.RequireClinic();
        var profile = Normalize(input);
        var protectedProfile = keys.CreateProtector(ProtectionScope).Protect(JsonSerializer.Serialize(profile));
        await using var db = await source.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        await BillingEndpoints.Get(db, clinic, tx, locked: true);
        await db.ExecuteAsync(new CommandDefinition("""
            INSERT INTO odonto.billing_profiles (clinic_id,protected_profile,updated_at)
            VALUES (@clinic,@protectedProfile,@now)
            ON CONFLICT (clinic_id) DO UPDATE SET protected_profile=excluded.protected_profile,updated_at=excluded.updated_at
            """, new { clinic, protectedProfile, now = clock.GetUtcNow() }, tx, cancellationToken: http.RequestAborted));
        await Audit.AddAsync(db, tx, actor, "billing.profile.updated", clinic);
        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.Ok(profile);
    }

    internal static BillingProfile Normalize(BillingProfileInput input)
    {
        var document = Input.Required(input.TaxId, "documento", 32);
        var taxId = input.DocumentType switch
        {
            "cpf" => PatientRules.Cpf(document)!,
            "cnpj" => NormalizeCnpj(document),
            _ => throw ApiException.Invalid("invalid_document_type", "Selecione CPF ou CNPJ.")
        };
        return new BillingProfile(Input.Required(input.LegalName, "nome fiscal", 150),
            Input.Email(input.BillingEmail), input.DocumentType, taxId);
    }

    private static string NormalizeCnpj(string value)
    {
        var canonical = new string(value.Where(c => c is not ('.' or '/' or '-') && !char.IsWhiteSpace(c)).ToArray())
            .ToUpperInvariant();
        if (canonical.Length != 14 || canonical.All(c => c == canonical[0]) ||
            canonical.Take(12).Any(c => !char.IsAsciiLetterOrDigit(c)) ||
            !char.IsAsciiDigit(canonical[12]) || !char.IsAsciiDigit(canonical[13]) ||
            CnpjDigit(canonical, 12) != canonical[12] - '0' || CnpjDigit(canonical, 13) != canonical[13] - '0')
        {
            throw ApiException.Invalid("invalid_cnpj", "Informe um CNPJ válido.");
        }
        return canonical;
    }

    private static int CnpjDigit(string value, int length)
    {
        var sum = 0;
        for (var index = 0; index < length; index++)
        {
            sum += (value[index] - '0') * ((length - 1 - index) % 8 + 2);
        }
        var remainder = sum % 11;
        return remainder < 2 ? 0 : 11 - remainder;
    }
}

internal sealed record BillingProfileInput(string? LegalName, string? BillingEmail, string? DocumentType, string? TaxId);
internal sealed record BillingProfile(string LegalName, string BillingEmail, string DocumentType, string TaxId);
