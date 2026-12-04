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

        await using var transaction = await connection.BeginTransactionAsync();
        await connection.ExecuteAsync("""
            INSERT INTO odonto.units (id,clinic_id,code,name,address,city,uf,active)
            VALUES (md5('demo scope unit')::uuid,@clinic,'U-DEMO','Unidade de Demonstração',
                'Rua de Teste','São Paulo','SP',true)
            ON CONFLICT (id) DO NOTHING;
            INSERT INTO odonto.procedures (id,clinic_id,code,name,duration,base_price,buffer_before,buffer_after,active)
            VALUES (md5('demo scope procedure')::uuid,@clinic,'P-DEMO','Consulta de Demonstração',30,100,0,0,true)
            ON CONFLICT (id) DO NOTHING;
            INSERT INTO odonto.dentists (id,clinic_id,name,cro,cro_uf,state)
            SELECT md5('demo scope dentist '||n)::uuid,@clinic,'Dentista de Demonstração '||n,
                '90000'||n,'SP','active' FROM generate_series(1,2) AS seq(n)
            ON CONFLICT (id) DO NOTHING;
            INSERT INTO odonto.dentist_units (clinic_id,dentist_id,unit_id)
            SELECT @clinic,md5('demo scope dentist '||n)::uuid,md5('demo scope unit')::uuid
            FROM generate_series(1,2) AS seq(n) ON CONFLICT DO NOTHING;
            INSERT INTO odonto.patients (id,clinic_id,dentist_id,name,age_group,cpf,whatsapp,state)
            SELECT md5('demo scope patient '||n)::uuid,@clinic,md5('demo scope dentist '||n)::uuid,
                'Paciente de Demonstração '||n,'adult','52998224725',false,'draft'
            FROM generate_series(1,2) AS seq(n) ON CONFLICT (id) DO NOTHING;
            INSERT INTO odonto.appointments (id,clinic_id,dentist_id,unit_id,patient_id,procedure_id,mode,
                starts_at,ends_at,busy_start,busy_end,duration,amount,currency,price_source,status,source)
            SELECT md5('demo scope appointment '||n)::uuid,@clinic,md5('demo scope dentist '||n)::uuid,
                md5('demo scope unit')::uuid,md5('demo scope patient '||n)::uuid,md5('demo scope procedure')::uuid,
                'private','2026-01-10 12:00Z','2026-01-10 12:30Z','2026-01-10 12:00Z','2026-01-10 12:30Z',
                30,100,'BRL','base','completed','manual'
            FROM generate_series(1,2) AS seq(n) ON CONFLICT (id) DO NOTHING;
            """, new { clinic = accounts[0].ClinicId }, transaction);
        await connection.ExecuteAsync("""
            INSERT INTO odonto.users (id,clinic_id,dentist_id,email,display_name,role,password_hash)
            VALUES (md5('demo scope user '||@Number)::uuid,@Clinic,md5('demo scope dentist '||@Number)::uuid,
                @Email,'Dentista de Demonstração '||@Number,'dentist',@Hash)
            ON CONFLICT (id) DO NOTHING;
            """, Enumerable.Range(1, 2).Select(number =>
        {
            var email = $"dentista{number}@clinica.example.test";
            return new
            {
                Clinic = accounts[0].ClinicId,
                Number = number,
                Email = email,
                Hash = hasher.HashPassword(email, password)
            };
        }), transaction);
        await transaction.CommitAsync();
        var privileged = new[]
        {
            (Id: Guid.Parse("20000000-0000-4000-8000-000000000004"), ClinicId: (Guid?)Guid.Parse("10000000-0000-4000-8000-000000000001"), Email: "admin@clinica.example.test", Name: "Administração Clínica", Role: "admin"),
            (Id: Guid.Parse("20000000-0000-4000-8000-000000000005"), ClinicId: (Guid?)null, Email: "operacao@odonto.example.test", Name: "Operação Modo Clínica", Role: "operator")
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
