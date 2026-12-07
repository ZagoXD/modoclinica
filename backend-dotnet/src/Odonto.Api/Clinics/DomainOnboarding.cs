using System.Security.Cryptography;
using System.Text.Json;
using Dapper;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static class DomainOnboarding
{
    private const string Columns = """
        hostname,mode,zone,token,array_to_json(nameservers)::text AS "NameserverData",expires_at AS "ExpiresAt",
        ownership_at AS "OwnershipAt",delegated_at AS "DelegatedAt"
        """;

    internal static void Map(RouteGroupBuilder api)
    {
        const string path = "/clinic/site/domain-request";
        api.MapGet(path, Read).Produces<DomainOnboardingView>().Produces(204);
        api.MapPut(path, Start).Produces<DomainOnboardingView>();
        api.MapPost(path + "/verify", Verify).Produces<DomainOnboardingView>();
        api.MapDelete(path, Cancel).Produces(204);
        const string operation = "/operations/clinics/{clinicId:guid}/site/domain-request";
        api.MapGet(operation, ReadForOperation).Produces<DomainOnboardingView>().Produces(204);
        api.MapPut(operation + "/nameservers", AssignNameservers).Produces<DomainOnboardingView>();
    }

    private static Task<IResult> Read(HttpContext http, ClinicData data, IConfiguration config, TimeProvider clock, IHostEnvironment environment) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            return await ReadResult(db, clinic, config, clock, environment);
        });

    private static async Task<IResult> ReadForOperation(Guid clinicId, HttpContext http, SessionAccess sessions,
        NpgsqlDataSource source, IConfiguration config, TimeProvider clock, IHostEnvironment environment)
    {
        var actor = await sessions.RequireAsync(http);
        actor.RequireRole("operator");
        await using var db = await source.OpenConnectionAsync(http.RequestAborted);
        return await ReadResult(db, clinicId, config, clock, environment);
    }

    private static async Task<IResult> ReadResult(NpgsqlConnection db, Guid clinic, IConfiguration config,
        TimeProvider clock, IHostEnvironment environment)
    {
        var row = await Find(db, clinic);
        if (row is null)
        {
            return TypedResults.NoContent();
        }

        var now = clock.GetUtcNow();
        var view = View(row, config, now);
        if (await ClinicSites.IsVerifiedBinding(db, clinic, row.Hostname, now, config, environment))
        {
            view = view with { State = "linked" };
        }
        else if (view.State == "awaiting_edge" && await db.QuerySingleAsync<bool>("""
            SELECT EXISTS(SELECT 1 FROM odonto.managed_site_hosts WHERE hostname=@Hostname AND clinic_id=@clinic AND edge_id IS NOT NULL)
            """, new { row.Hostname, clinic }))
        {
            view = view with { State = "awaiting_tls" };
        }
        if (view.State == "awaiting_edge" && BillingEndpoints.RequiresPaidUpgrade(await BillingEndpoints.Get(db, clinic)))
        {
            view = view with { State = "upgrade_required" };
        }
        return TypedResults.Ok(view);
    }

    private static Task<DomainOnboardingView> Start(DomainOnboardingInput input, HttpContext http,
        ClinicData data, IConfiguration config, TimeProvider clock) =>
        data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            if (input.Mode is not ("connect" or "migrate" or "register"))
            {
                throw ApiException.Invalid("invalid_domain_mode", "Escolha como quer configurar o domínio.");
            }

            var host = ExternalHost(input.Hostname);
            var zone = input.Mode == "migrate" ? ExternalHost(input.Zone) : null;
            if (zone is not null && host != zone && !host.EndsWith("." + zone, StringComparison.Ordinal))
            {
                throw ApiException.Invalid("invalid_domain_zone", "O endereço do site deve pertencer à zona informada.");
            }
            var now = clock.GetUtcNow();
            await DomainExits.RequireNoPending(db, tx, clinic);
            await RequireNoRegistration(db, tx, clinic);
            var existing = await Find(db, clinic, tx);
            if (existing is not null && existing.ExpiresAt > now.UtcDateTime &&
                (existing.Hostname, existing.Mode, existing.Zone) == (host, input.Mode, zone))
            {
                return View(existing, config, now);
            }

            var token = "modo-clinica-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
            var expires = now.AddDays(7);
            var row = await db.QuerySingleAsync<Request>("""
                INSERT INTO odonto.domain_onboarding (clinic_id,hostname,mode,zone,token,expires_at)
                VALUES (@clinic,@host,@Mode,@zone,@token,@expires)
                ON CONFLICT (clinic_id) DO UPDATE SET hostname=excluded.hostname, mode=excluded.mode,
                    zone=excluded.zone, token=excluded.token, expires_at=excluded.expires_at,
                    nameservers=NULL, ownership_at=NULL, delegated_at=NULL
                RETURNING
                """ + " " + Columns, new { clinic, host, input.Mode, zone, token, expires }, tx);
            if (BillingEndpoints.RequiresPaidUpgrade(await BillingEndpoints.Get(db, clinic, tx)))
            {
                await db.ExecuteAsync("""
                    INSERT INTO odonto.clinic_sites (clinic_id) VALUES (@clinic) ON CONFLICT DO NOTHING
                    """, new { clinic }, tx);
            }
            await Audit.AddAsync(db, tx, actor, "site.domain_onboarding.requested", clinic);
            return View(row, config, now);
        });

    private static Task<DomainOnboardingView> Verify(HttpContext http, ClinicData data, DomainDns dns, DomainAutomation automation,
        IConfiguration config, TimeProvider clock) =>
        data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var row = await Find(db, clinic, tx) ?? throw ApiException.NotFound();
            var now = clock.GetUtcNow();
            if (row.ExpiresAt <= now.UtcDateTime || row.Mode == "register")
            {
                throw ApiException.Conflict("domain_proof_unavailable", "Inicie uma verificação de domínio existente.");
            }
            var records = await dns.Lookup(ProofName(row), 16, "TXT", http.RequestAborted);
            var owns = records.Contains("\"" + row.Token + "\"", StringComparer.Ordinal);
            var delegated = owns && row.Nameservers is not null && (await dns.Lookup(row.Zone!, 2, "NS", http.RequestAborted))
                .Select(NameServer).ToHashSet(StringComparer.Ordinal).SetEquals(row.Nameservers);
            await DomainExits.RequireNoPending(db, tx, clinic);
            var automated = automation.Enabled
                ? await automation.Advance(db, tx, actor, clinic, row.Hostname, row.Mode, row.Zone, owns, now, http.RequestAborted)
                : null;
            var nameservers = automated?.Nameservers ?? row.Nameservers;
            var nameserverData = automated?.NameserverData ?? row.NameserverData;
            owns = automated?.Owns ?? owns;
            delegated = automated?.Delegated ?? delegated;
            var verified = owns ? (DateTime?)now.UtcDateTime : null;
            var delegatedAt = delegated ? (DateTime?)now.UtcDateTime : null;
            await db.ExecuteAsync("""
                UPDATE odonto.domain_onboarding SET ownership_at=@verified,delegated_at=@delegatedAt,nameservers=@nameservers
                WHERE clinic_id=@clinic
                """, new { clinic, verified, delegatedAt, nameservers }, tx);
            if (owns && row.OwnershipAt is null)
            {
                await Audit.AddAsync(db, tx, actor, "site.domain_onboarding.ownership_verified", clinic);
            }

            var view = View(row with { OwnershipAt = verified, DelegatedAt = delegatedAt, NameserverData = nameserverData }, config, now);
            return view with { State = automated?.State ?? view.State };
        });

    private static async Task<DomainOnboardingView> AssignNameservers(Guid clinicId, NameserverInput input,
        HttpContext http, SessionAccess sessions, NpgsqlDataSource source, IConfiguration config, TimeProvider clock)
    {
        var actor = await sessions.RequireAsync(http);
        actor.RequireRole("operator");
        var servers = input.Nameservers?.Select(NameServer).Distinct(StringComparer.Ordinal).ToArray() ?? [];
        if (servers.Length is < 2 or > 8 || servers.Any(server => !server.EndsWith(".ns.cloudflare.com", StringComparison.Ordinal) ||
            Uri.CheckHostName(server) != UriHostNameType.Dns))
        {
            throw ApiException.Invalid("invalid_cloudflare_nameservers", "Informe os nameservers atribuídos pela Cloudflare a esta zona.");
        }

        await using var db = await source.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        await BillingEndpoints.RequireOperational(db, tx, clinicId, clock);
        var row = await Find(db, clinicId, tx) ?? throw ApiException.NotFound();
        var now = clock.GetUtcNow();
        if (row.Mode != "migrate" || row.Zone != input.Zone || row.OwnershipAt is null || row.ExpiresAt <= now.UtcDateTime)
        {
            throw ApiException.Conflict("domain_zone_not_verified", "Confira a prova de posse da zona antes de registrar a delegação.");
        }

        await db.ExecuteAsync("""
            UPDATE odonto.domain_onboarding SET nameservers=@servers,delegated_at=NULL WHERE clinic_id=@clinicId
            """, new { clinicId, servers }, tx);
        await Audit.AddAsync(db, tx, actor, "site.domain_onboarding.nameservers_assigned", clinicId, clinicId);
        await tx.CommitAsync(http.RequestAborted);
        return View(row with { NameserverData = JsonSerializer.Serialize(servers), DelegatedAt = null }, config, now);
    }

    private static Task<IResult> Cancel(HttpContext http, ClinicData data) =>
        data.Write<IResult>(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            await RequireNoRegistration(db, tx, clinic);
            var deleted = await db.ExecuteAsync("DELETE FROM odonto.domain_onboarding WHERE clinic_id=@clinic", new { clinic }, tx);
            if (deleted > 0)
            {
                await Audit.AddAsync(db, tx, actor, "site.domain_onboarding.cancelled", clinic);
            }
            return TypedResults.NoContent();
        });

    private static Task<Request?> Find(NpgsqlConnection db, Guid clinic, NpgsqlTransaction? tx = null) =>
        db.QuerySingleOrDefaultAsync<Request>("SELECT " + Columns + " FROM odonto.domain_onboarding WHERE clinic_id=@clinic", new { clinic }, tx);

    private static async Task RequireNoRegistration(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinic)
    {
        if (await db.QuerySingleAsync<bool>("""
            SELECT EXISTS (SELECT 1 FROM odonto.registrar_orders WHERE clinic_id=@clinic AND state IN ('pending','action_required','registered'))
            """, new { clinic }, tx))
        {
            throw ApiException.Conflict("registration_in_progress", "Acompanhe o registro em andamento antes de iniciar outro pedido.");
        }
    }

    internal static async Task RequireVerifiedRequest(NpgsqlConnection db, NpgsqlTransaction tx,
        Guid clinic, string host, DateTimeOffset now)
    {
        var request = await Find(db, clinic, tx);
        if (request?.Hostname == host && State(request, now) != "awaiting_edge")
        {
            throw ApiException.Conflict("domain_ownership_pending", "Confirme a posse do domínio e a configuração do DNS antes de vinculá-lo.");
        }
    }

    private static string ExternalHost(string? input)
    {
        var host = ClinicSites.Hostname(input);
        if (host.Length > 240 || host.EndsWith(".modoclinica.com", StringComparison.Ordinal))
        {
            throw ApiException.Invalid("invalid_hostname", "Informe um domínio externo ao Modo Clínica.");
        }
        return host;
    }

    private static string NameServer(string? value) => value?.Trim().TrimEnd('.').ToLowerInvariant() ?? "";

    private static string ProofName(Request row) => "_modoclinica." + (row.Zone ?? row.Hostname);

    private static DomainOnboardingView View(Request row, IConfiguration config, DateTimeOffset now) =>
        new(row.Hostname, row.Mode, row.Zone, State(row, now), row.Mode == "register" ? null : ProofName(row),
            row.Mode == "register" ? null : row.Token, CnameTarget(config),
            row.Nameservers ?? [], row.ExpiresAt, DomainCloudflare.Configured(config) ? true : null);

    internal static string? CnameTarget(IConfiguration config) =>
        config["Cloudflare:CnameTarget"] ?? config["App:DomainCnameTarget"] ?? (config["App:PublicOrigin"] switch
        {
            "https://modoclinica.com" => "sites-prod.modoclinica.com",
            "https://dev.modoclinica.com" => "sites-dev.modoclinica.com",
            _ => null
        });

    private static string State(Request row, DateTimeOffset now) =>
        row.ExpiresAt <= now.UtcDateTime ? "expired" : row.Mode switch
        {
            "register" => "awaiting_quote",
            _ when row.OwnershipAt is null => "awaiting_txt",
            "migrate" when row.Nameservers is null => "awaiting_zone",
            "migrate" when row.DelegatedAt is null => "awaiting_nameservers",
            _ => "awaiting_edge"
        };

    private sealed record Request(string Hostname, string Mode, string? Zone, string Token, string? NameserverData,
        DateTime ExpiresAt, DateTime? OwnershipAt, DateTime? DelegatedAt)
    {
        internal string[]? Nameservers => NameserverData is null ? null : JsonSerializer.Deserialize<string[]>(NameserverData);
    }
}

internal sealed record DomainOnboardingInput(string? Hostname, string? Mode, string? Zone);
internal sealed record NameserverInput(string? Zone, string[]? Nameservers);
internal sealed record DomainOnboardingView(string Hostname, string Mode, string? Zone, string State, string? TxtName,
    string? TxtValue, string? CnameTarget, string[] Nameservers, DateTime ExpiresAt,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    bool? Automatic = null);
