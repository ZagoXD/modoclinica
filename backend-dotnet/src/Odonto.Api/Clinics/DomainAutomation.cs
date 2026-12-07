using System.Text.Json;
using Dapper;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal sealed class DomainAutomation(
    DomainCloudflare cloudflare, DomainDns dns, IConfiguration config, IHostEnvironment environment)
{
    internal bool Enabled => cloudflare.Enabled;

    internal async Task<DomainAutomationResult?> Advance(NpgsqlConnection db, NpgsqlTransaction tx, Actor actor, Guid clinic,
        string hostname, string mode, string? zoneName, bool owns, DateTimeOffset now, CancellationToken token)
    {
        var subscription = await BillingEndpoints.Get(db, clinic, tx);
        var allowed = ClinicSites.CanPublish(hostname, clinic, false, null, now, config, environment, subscription);
        if (!allowed)
        {
            return null;
        }

        var zone = zoneName is null ? await cloudflare.FindParent(hostname, token) : await cloudflare.FindZone(zoneName, token);
        // The configured internal coupon clinic can use free hostnames in zones already active in our account.
        var ownedPilot = zone?.Status == "active" && (subscription.CouponCode == "CORTESIA30" || BillingEndpoints.HasPaidSite(subscription, now)) &&
            Demonstration.IsConfiguredClinic(config, clinic);
        if (!owns && !ownedPilot)
        {
            return new(false, null, false, null);
        }

        string[]? nameservers = null;
        if (mode == "migrate")
        {
            zone ??= await cloudflare.EnsureZone(zoneName!, token);
            nameservers = zone.NameServers;
            var parent = await dns.Lookup(zone.Name, 2, "NS", token);
            if (zone.Status != "active" || !parent.Select(NormalizeDns).ToHashSet(StringComparer.Ordinal)
                .SetEquals(nameservers.Select(NormalizeDns)))
            {
                return new(true, nameservers, false, null);
            }
        }

        if (BillingEndpoints.RequiresPaidUpgrade(subscription))
        {
            return new(true, nameservers, mode == "migrate", "upgrade_required");
        }

        var managedZone = zone?.Status == "active" ? zone : null;
        var edge = await ReserveEdge(db, tx, clinic, hostname, managedZone, token);

        var routed = managedZone is not null ||
            (await dns.Lookup(hostname, 5, "CNAME", token)).Select(NormalizeDns).Contains(cloudflare.Target, StringComparer.Ordinal);
        if (!routed || edge.Status != "active" || edge.Ssl.Status != "active")
        {
            return new(true, nameservers, mode == "migrate", "awaiting_tls");
        }

        await Bind(db, tx, actor, clinic, hostname, edge.Id, now);
        return new(true, nameservers, mode == "migrate", "linked");
    }

    private async Task<DomainCloudflare.EdgeHost> ReserveEdge(NpgsqlConnection db, NpgsqlTransaction tx,
        Guid clinic, string hostname, DomainCloudflare.Zone? managedZone, CancellationToken token)
    {
        // Serialize quota checks for the account writer and reserve each hostname for a single clinic.
        await db.ExecuteAsync("SELECT pg_advisory_xact_lock(750194420113)", transaction: tx);
        await db.ExecuteAsync("""
            INSERT INTO odonto.managed_site_hosts (hostname,clinic_id) VALUES (@hostname,@clinic)
            ON CONFLICT (hostname) DO NOTHING
            """, new { hostname, clinic }, tx);
        var reservation = await db.QuerySingleAsync<Reservation>("""
            SELECT clinic_id AS "ClinicId",edge_id AS "EdgeId" FROM odonto.managed_site_hosts WHERE hostname=@hostname
            """, new { hostname }, tx);
        if (reservation.ClinicId != clinic ||
            await db.QuerySingleAsync<bool>("SELECT EXISTS(SELECT 1 FROM odonto.clinic_sites WHERE hostname=@hostname AND clinic_id<>@clinic)",
                new { hostname, clinic }, tx))
        {
            throw ApiException.Conflict("hostname_in_use", "O hostname já está vinculado.");
        }

        var edge = await cloudflare.FindEdge(hostname, token);
        if (edge is not null && edge.Id != reservation.EdgeId &&
            (!Demonstration.IsConfiguredClinic(config, clinic) ||
             (hostname != config["App:DemoSiteHostname"] && hostname != config["Cloudflare:PilotHost"])))
        {
            throw ApiException.Conflict("domain_edge_already_exists", "A operação precisa conferir o vínculo já existente na Cloudflare.");
        }
        if (edge is not null && (edge.Hostname != hostname || edge.Origin != cloudflare.Target))
        {
            throw ApiException.Conflict("domain_origin_mismatch", "O endereço usa outra origem na Cloudflare.");
        }
        if (managedZone is not null)
        {
            await cloudflare.EnsureCname(managedZone, hostname, token);
        }
        edge ??= await cloudflare.CreateEdge(hostname, token);
        if (edge.Hostname != hostname || edge.Origin != cloudflare.Target)
        {
            throw ApiException.Conflict("domain_origin_mismatch", "A Cloudflare não confirmou a origem solicitada.");
        }

        await db.ExecuteAsync("UPDATE odonto.managed_site_hosts SET edge_id=@Id WHERE hostname=@hostname",
            new { edge.Id, hostname }, tx);
        return edge;
    }

    private static async Task Bind(NpgsqlConnection db, NpgsqlTransaction tx, Actor actor, Guid clinic,
        string hostname, string edgeId, DateTimeOffset now)
    {
        var alreadyLinked = await db.QuerySingleAsync<bool>("""
            SELECT EXISTS (SELECT 1 FROM odonto.clinic_sites WHERE clinic_id=@clinic AND hostname=@hostname AND verified_at IS NOT NULL)
            """, new { clinic, hostname }, tx);
        await db.ExecuteAsync("""
            UPDATE odonto.managed_site_hosts SET verified_at=@now
            WHERE hostname=@hostname AND clinic_id=@clinic AND edge_id=@edgeId;
            INSERT INTO odonto.clinic_sites (clinic_id,hostname,verified_at)
            VALUES (@clinic,@hostname,@now)
            ON CONFLICT (clinic_id) DO UPDATE SET
              hostname=excluded.hostname, verified_at=excluded.verified_at,
              published=CASE WHEN odonto.clinic_sites.hostname=excluded.hostname THEN odonto.clinic_sites.published END,
              previous_publication=CASE WHEN odonto.clinic_sites.hostname=excluded.hostname THEN odonto.clinic_sites.previous_publication END,
              published_at=CASE WHEN odonto.clinic_sites.hostname=excluded.hostname THEN odonto.clinic_sites.published_at END,
              legacy_entitled_hostname=CASE WHEN odonto.clinic_sites.hostname=excluded.hostname
                THEN odonto.clinic_sites.legacy_entitled_hostname END
            """, new { clinic, hostname, now, edgeId }, tx);
        if (!alreadyLinked)
        {
            await Audit.AddAsync(db, tx, actor, "site.hostname.activated", clinic);
        }
    }

    private static string NormalizeDns(string value) => value.Trim().TrimEnd('.').ToLowerInvariant();

    private sealed record Reservation(Guid ClinicId, string? EdgeId);
}

internal sealed record DomainAutomationResult(bool Owns, string[]? Nameservers, bool Delegated, string? State)
{
    internal string? NameserverData => Nameservers is null ? null : JsonSerializer.Serialize(Nameservers);
}
