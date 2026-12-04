using Dapper;
using Microsoft.AspNetCore.Identity;
using Npgsql;

namespace Odonto.Api.Infrastructure;

internal static class DemoSeed
{
    internal static async Task ApplyAsync(NpgsqlDataSource dataSource)
    {
        await using var connection = await dataSource.OpenConnectionAsync();
        await connection.ExecuteAsync("""
            INSERT INTO odonto.clinics (id, slug, name)
            VALUES
                ('10000000-0000-4000-8000-000000000001', 'clinica-demo', 'Clínica Demo'),
                ('10000000-0000-4000-8000-000000000002', 'consultorio-demo', 'Consultório Demo')
            ON CONFLICT (id) DO NOTHING;
            """);
        await connection.ExecuteAsync("""
            INSERT INTO odonto.subscriptions (clinic_id, plan) VALUES
                ('10000000-0000-4000-8000-000000000001', 'clinic'),
                ('10000000-0000-4000-8000-000000000002', 'solo')
            ON CONFLICT (clinic_id) DO NOTHING;
            """);

        const string password = "Demo-local-only-2026!";
        var hasher = new PasswordHasher<string>();
        var accounts = new[]
        {
            (Id: Guid.Parse("20000000-0000-4000-8000-000000000001"), ClinicId: Guid.Parse("10000000-0000-4000-8000-000000000001"), Email: "recepcao@clinica.example.test", Name: "Recepção Clínica"),
            (Id: Guid.Parse("20000000-0000-4000-8000-000000000002"), ClinicId: Guid.Parse("10000000-0000-4000-8000-000000000002"), Email: "recepcao@consultorio.example.test", Name: "Recepção Consultório"),
            (Id: Guid.Parse("20000000-0000-4000-8000-000000000003"), ClinicId: Guid.Parse("10000000-0000-4000-8000-000000000001"), Email: "recuperacao@clinica.example.test", Name: "Conta de recuperação")
        };
        await connection.ExecuteAsync("""
            INSERT INTO odonto.users (id, clinic_id, email, display_name, role, password_hash)
            VALUES (@Id, @ClinicId, @Email, @Name, 'reception', @Hash)
            ON CONFLICT (id) DO NOTHING;
            """, accounts.Select(user => new
        {
            user.Id,
            user.ClinicId,
            user.Email,
            user.Name,
            Hash = hasher.HashPassword(user.Email, password)
        }));
        var privileged = new[]
        {
            (Id: Guid.Parse("20000000-0000-4000-8000-000000000004"), ClinicId: (Guid?)Guid.Parse("10000000-0000-4000-8000-000000000001"), Email: "admin@clinica.example.test", Name: "Administração Clínica", Role: "admin"),
            (Id: Guid.Parse("20000000-0000-4000-8000-000000000005"), ClinicId: (Guid?)null, Email: "operacao@odonto.example.test", Name: "Operação OdontoMais", Role: "operator")
        };
        await connection.ExecuteAsync("""
            INSERT INTO odonto.users (id, clinic_id, email, display_name, role, password_hash)
            VALUES (@Id, @ClinicId, @Email, @Name, @Role, @Hash)
            ON CONFLICT (id) DO NOTHING;
            """, privileged.Select(user => new
        {
            user.Id,
            user.ClinicId,
            user.Email,
            user.Name,
            user.Role,
            Hash = hasher.HashPassword(user.Email, password)
        }));
    }
}
