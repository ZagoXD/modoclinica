using Dapper;
using Npgsql;

namespace Odonto.Api.Infrastructure;

public static class DatabaseMigrations
{
    public static async Task ApplyAsync(NpgsqlDataSource dataSource)
    {
        await using var connection = await dataSource.OpenConnectionAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        await connection.ExecuteAsync("""
            SELECT pg_advisory_xact_lock(591221230184);
            CREATE SCHEMA IF NOT EXISTS odonto;
            CREATE TABLE IF NOT EXISTS odonto.schema_migrations (
                name text PRIMARY KEY,
                applied_at timestamptz NOT NULL DEFAULT now()
            );
            """, transaction: transaction);

        var existing = (await connection.QueryAsync<string>(
            "SELECT name FROM odonto.schema_migrations", transaction: transaction)).ToHashSet();
        var assembly = typeof(DatabaseMigrations).Assembly;
        foreach (var resource in assembly.GetManifestResourceNames()
            .Where(name => name.StartsWith("Odonto.Api.Migrations.", StringComparison.Ordinal))
            .Order(StringComparer.Ordinal))
        {
            if (existing.Contains(resource))
            {
                continue;
            }

            using var stream = assembly.GetManifestResourceStream(resource)
                ?? throw new InvalidOperationException($"Migration resource {resource} is missing.");
            using var reader = new StreamReader(stream);
            await connection.ExecuteAsync(await reader.ReadToEndAsync(), transaction: transaction);
            await connection.ExecuteAsync(
                "INSERT INTO odonto.schema_migrations (name) VALUES (@resource)",
                new { resource }, transaction);
        }

        await transaction.CommitAsync();
    }
}
