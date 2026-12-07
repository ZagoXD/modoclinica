using Dapper;
using Npgsql;

namespace Odonto.Api.Messaging;

internal static class WhatsAppQuota
{
    internal static async Task<string> Simulate(
        NpgsqlConnection db, NpgsqlTransaction tx, Guid clinic, long id,
        string kind, IConfiguration configuration, DateTimeOffset now)
    {
        var reservation = await db.QuerySingleAsync<string>(
            "SELECT odonto.reserve_whatsapp_quota(@clinic,@id,@now)", new { clinic, id, now }, tx);
        switch (reservation)
        {
            case "unmetered":
            case "accepted":
                return "simulated";
            case "released":
                return "failed";
            case "retained":
                return "review";
            case "blocked":
                return "quota_blocked";
        }

        return configuration[$"WhatsApp:QuotaFixtureResult:{kind}"] switch
        {
            "uncertain" => "review",
            "rejected" => await Complete(db, tx, clinic, id, "released"),
            _ => await Complete(db, tx, clinic, id, "accepted")
        };
    }

    private static async Task<string> Complete(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinic, long id, string state)
    {
        await db.ExecuteAsync("""
            UPDATE odonto.whatsapp_quota_reservations SET state=@state
            WHERE clinic_id=@clinic AND job_id=@id AND state='held'
            """, new { clinic, id, state }, tx);
        return state == "accepted" ? "simulated" : "failed";
    }
}
