using Dapper;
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
    }
}
