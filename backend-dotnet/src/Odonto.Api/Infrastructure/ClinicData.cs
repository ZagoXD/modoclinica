using Dapper;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Identity;

namespace Odonto.Api.Infrastructure;

internal sealed class ClinicData(SessionAccess sessions, NpgsqlDataSource database, TimeProvider clock)
{
    internal async Task<T> Read<T>(HttpContext http, Func<NpgsqlConnection, Actor, Guid, Task<T>> read)
    {
        var actor = await sessions.RequireAsync(http);
        var clinic = actor.RequireClinic();
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        return await read(db, actor, clinic);
    }

    internal async Task<T> Write<T>(
        HttpContext http, string[] roles,
        Func<NpgsqlConnection, NpgsqlTransaction, Actor, Guid, Plan, Task<T>> write)
    {
        var actor = await sessions.RequireAsync(http);
        var clinic = actor.RequireClinic();
        actor.RequireRole(roles);
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        try
        {
            var plan = await BillingEndpoints.RequireOperational(db, tx, clinic, clock);
            var result = await write(db, tx, actor, clinic, plan);
            await tx.CommitAsync(http.RequestAborted);
            return result;
        }
        catch (PostgresException error) when (error.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw ApiException.Conflict("duplicate", "Já existe um registro com esses dados.");
        }
        catch (PostgresException error) when (error.SqlState == PostgresErrorCodes.ExclusionViolation)
        {
            throw ApiException.Conflict("slot_unavailable", "O horário não está disponível.");
        }
    }

    internal static async Task RequireUnit(
        NpgsqlConnection db, NpgsqlTransaction? tx, Guid clinic, Guid id, bool active = false)
    {
        var exists = await db.QuerySingleAsync<bool>("""
            SELECT EXISTS(SELECT 1 FROM odonto.units WHERE clinic_id = @clinic AND id = @id
                          AND (NOT @active OR active))
            """, new { clinic, id, active }, tx);
        if (!exists)
        {
            throw ApiException.NotFound();
        }
    }
}
