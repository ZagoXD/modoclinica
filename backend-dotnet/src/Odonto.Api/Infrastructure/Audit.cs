using Dapper;
using Npgsql;
using Odonto.Api.Identity;

namespace Odonto.Api.Infrastructure;

internal static class Audit
{
    internal static Task AddAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Actor actor,
        string action, Guid? objectId = null, Guid? clinicId = null)
    {
        return connection.ExecuteAsync("""
            INSERT INTO odonto.audit (clinic_id, actor_id, action, object_id)
            VALUES (@clinicId, @actorId, @action, @objectId)
            """, new { clinicId = clinicId ?? actor.ClinicId, actorId = actor.Id, action, objectId },
            transaction);
    }
}
