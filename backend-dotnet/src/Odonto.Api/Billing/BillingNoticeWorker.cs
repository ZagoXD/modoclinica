using Dapper;
using Npgsql;

namespace Odonto.Api.Billing;

internal sealed class BillingNoticeWorker(
    NpgsqlDataSource database, IHostEnvironment environment, IConfiguration configuration,
    TimeProvider clock, ILogger<BillingNoticeWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var providerTest = Checkout.Mode(environment, configuration) == "test";
        while (true)
        {
            await Task.Delay(TimeSpan.FromSeconds(5), clock, stoppingToken);
            try
            {
                await using var db = await database.OpenConnectionAsync(stoppingToken);
                var now = clock.GetUtcNow();
                var zones = providerTest
                    ? [BillingCalendar.ProviderTimeZone]
                    : (await db.QueryAsync<string>(new CommandDefinition("""
                        SELECT DISTINCT c.time_zone
                        FROM odonto.clinics c JOIN odonto.subscriptions s ON c.id=s.clinic_id
                        WHERE c.state='active' AND NOT s.is_demonstration AND s.overdue_since IS NOT NULL
                        """, cancellationToken: stoppingToken))).ToArray();
                var localDates = zones.Select(zone => BillingCalendar.LocalDate(now, zone)).ToArray();
                await db.ExecuteAsync(new CommandDefinition("""
                    WITH due AS (
                        SELECT s.clinic_id,cycle.due_on,calendar.today-cycle.due_on AS days
                        FROM odonto.subscriptions s JOIN odonto.clinics c ON c.id=s.clinic_id
                        JOIN unnest(@zones::text[],@localDates::date[]) AS calendar(zone,today)
                            ON calendar.zone=CASE WHEN @providerTest THEN @providerZone ELSE c.time_zone END
                        CROSS JOIN LATERAL (
                            SELECT CASE WHEN @providerTest THEN s.test_paid_until ELSE s.overdue_since END AS due_on
                        ) cycle
                        WHERE c.state='active' AND NOT s.is_demonstration
                          AND calendar.today-cycle.due_on IN (0,3,7)
                        FOR UPDATE OF s SKIP LOCKED
                    )
                    INSERT INTO odonto.notifications (clinic_id,user_id,kind,created_at,billing_due_on)
                    SELECT due.clinic_id,u.id,'billing_grace_' || due.days,@now,due.due_on
                    FROM due JOIN odonto.users u ON u.clinic_id=due.clinic_id
                    WHERE u.role='admin' AND u.active
                    ON CONFLICT (clinic_id,user_id,kind,billing_due_on) WHERE billing_due_on IS NOT NULL DO NOTHING
                    """, new { providerTest, now, zones, localDates, providerZone = BillingCalendar.ProviderTimeZone },
                    cancellationToken: stoppingToken));
            }
            catch (NpgsqlException error) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning("Billing notices temporarily unavailable: {ErrorType}", error.GetType().Name);
            }
        }
    }
}
