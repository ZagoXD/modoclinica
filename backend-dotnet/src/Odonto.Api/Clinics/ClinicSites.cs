using System.Globalization;
using System.Text.Json;
using Dapper;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static class ClinicSites
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly TimeSpan ProofValidity = TimeSpan.FromDays(30);

    internal static void Map(RouteGroupBuilder api)
    {
        api.MapGet("/public/clinic-sites/{hostname}", Published).Produces<PublishedClinicSite>();
        api.MapGet("/clinic/site", Read).Produces<ClinicSiteView>();
        api.MapPut("/clinic/site/draft", Draft).Produces<ClinicSiteView>();
        api.MapPost("/clinic/site/publication", Publish).Produces<ClinicSiteView>();
        api.MapPost("/clinic/site/rollback", Rollback).Produces<ClinicSiteView>();
        api.MapPut("/clinic/site/demo-domain", BindDemo).Produces<ClinicSiteView>();
        api.MapDelete("/clinic/site/demo-domain", DetachDemo).Produces(204);
        api.MapPut("/operations/clinics/{clinicId:guid}/site", Bind).Produces<ClinicSiteView>();
        api.MapDelete("/operations/clinics/{clinicId:guid}/site", Pause);
    }

    internal static string Hostname(string? input)
    {
        if (string.IsNullOrWhiteSpace(input) || input.Length > 254)
        {
            throw InvalidHost();
        }
        string host;
        try
        {
            var ascii = new IdnMapping { UseStd3AsciiRules = true }.GetAscii(input.Trim());
            host = (ascii.EndsWith('.') ? ascii[..^1] : ascii).ToLowerInvariant();
        }
        catch (ArgumentException)
        {
            throw InvalidHost();
        }

        if (host.Length > 253 || !host.Contains('.') || Uri.CheckHostName(host) != UriHostNameType.Dns ||
            host is "dev.modoclinica.com" or "www.modoclinica.com" or "modoclinica.com" or "sites-dev.modoclinica.com" ||
            host.EndsWith(".localhost", StringComparison.Ordinal) || host.EndsWith(".local", StringComparison.Ordinal))
        {
            throw InvalidHost();
        }
        return host;
    }

    internal static bool ApprovedFor(
        string host, Guid clinic, string? approvals, bool development, DateTimeOffset now, DateTime? releasedAt = null)
    {
        string? approval = null;
        foreach (var entry in (approvals ?? "").Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
        {
            var separator = entry.IndexOf('=');
            if (!(separator < 0 ? entry.AsSpan() : entry.AsSpan(0, separator)).SequenceEqual(host))
            {
                continue;
            }

            if (approval is not null)
            {
                return false;
            }

            approval = entry;
        }

        if (approval is null)
        {
            return false;
        }

        if (approval.Length == host.Length)
        {
            return releasedAt is null && development && host.EndsWith(".example.test", StringComparison.Ordinal);
        }

        var claim = approval.AsSpan(host.Length + 1);
        var separatorAt = claim.IndexOf('@');
        if (!Guid.TryParseExact(separatorAt < 0 ? claim : claim[..separatorAt], "D", out var id) || id != clinic)
        {
            return false;
        }

        if (separatorAt < 0)
        {
            return releasedAt is null;
        }

        return long.TryParse(claim[(separatorAt + 1)..], NumberStyles.None, CultureInfo.InvariantCulture, out var evidence) &&
            evidence <= now.ToUnixTimeMilliseconds() &&
            (releasedAt is null || evidence > new DateTimeOffset(releasedAt.Value).ToUnixTimeMilliseconds());
    }

    private static bool CurrentProof(
        string? host, Guid clinic, DateTime? verifiedAt, DateTime? releasedAt, DateTimeOffset now,
        IConfiguration configuration, IHostEnvironment environment, bool managed = false) =>
        host is not null && verifiedAt is { } date && date <= now.UtcDateTime && date > (now - ProofValidity).UtcDateTime &&
        ((managed && (releasedAt is null || date > releasedAt)) ||
         ApprovedFor(host, clinic, configuration["App:VerifiedSiteHosts"], environment.IsDevelopment(), now, releasedAt));

    private static ApiException InvalidHost() =>
        ApiException.Invalid("invalid_hostname", "Informe apenas um hostname público e disponível.");

    private static async Task<IResult> Published(
        string hostname, NpgsqlDataSource database, HttpContext http, TimeProvider clock,
        IConfiguration configuration, IWebHostEnvironment environment)
    {
        var canonical = Hostname(hostname);
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        var row = await db.QuerySingleOrDefaultAsync<PublishedRow>("""
            SELECT s.clinic_id AS "ClinicId", s.published::text AS "Json", s.verified_at AS "VerifiedAt",
                (SELECT max(completed_at) FROM odonto.domain_exits e WHERE e.hostname=s.hostname) AS "ReleasedAt",
                COALESCE(s.hostname=s.legacy_entitled_hostname,FALSE) AS "LegacyEntitled",
                COALESCE(m.verified_at=s.verified_at,FALSE) AS "Managed"
            FROM odonto.clinic_sites s JOIN odonto.clinics c ON c.id=s.clinic_id
            LEFT JOIN odonto.managed_site_hosts m ON m.hostname=s.hostname AND m.clinic_id=s.clinic_id
            WHERE s.hostname=@canonical AND s.verified_at IS NOT NULL AND s.published IS NOT NULL
              AND c.state='active'
            """, new { canonical }) ?? throw ApiException.NotFound();
        var now = clock.GetUtcNow();
        if (!CurrentProof(canonical, row.ClinicId, row.VerifiedAt, row.ReleasedAt, now, configuration, environment, row.Managed))
        {
            throw ApiException.NotFound();
        }

        var subscription = await BillingEndpoints.Get(db, row.ClinicId);
        if (!BillingEndpoints.State(subscription, clock).CanOperate ||
            !CanPublish(canonical, row.ClinicId, row.LegacyEntitled, row.ReleasedAt, now, configuration, environment, subscription))
        {
            throw ApiException.NotFound();
        }

        http.Response.Headers["X-Modo-Site-Indexable"] =
            Indexable(canonical, row.ClinicId, subscription.IsDemonstration, configuration["App:IndexableSiteHosts"], now, row.ReleasedAt)
                ? "true" : "false";
        return TypedResults.Ok(new PublishedClinicSite(canonical, JsonSerializer.Deserialize<ClinicSiteContent>(row.Json, Json)!));
    }

    internal static bool Indexable(
        string hostname, Guid clinic, bool demonstration, string? approvals, DateTimeOffset now, DateTime? releasedAt) =>
        !demonstration &&
        !hostname.EndsWith(".example.test", StringComparison.Ordinal) &&
        !hostname.EndsWith(".modoclinica.com", StringComparison.Ordinal) &&
        ApprovedFor(hostname, clinic, approvals, false, now, releasedAt);

    private static Task<ClinicSiteView> Read(
        HttpContext http, ClinicData data, TimeProvider clock, IConfiguration configuration, IWebHostEnvironment environment) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            return await View(db, null, await ReadSite(db, clinic, null), clinic, clock.GetUtcNow(), configuration, environment);
        });

    private static Task<ClinicSiteView> Draft(
        ClinicSiteContent input, HttpContext http, ClinicData data, TimeProvider clock,
        IConfiguration configuration, IWebHostEnvironment environment) =>
        data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var draft = JsonSerializer.Serialize(Normalize(input), Json);
            var count = await db.ExecuteAsync("""
                UPDATE odonto.clinic_sites SET draft=CAST(@draft AS jsonb) WHERE clinic_id=@clinic
                """, new { clinic, draft }, tx);
            if (count == 0)
            {
                throw ApiException.NotFound();
            }
            await Audit.AddAsync(db, tx, actor, "site.draft.saved");
            return await View(db, tx, await ReadSite(db, clinic, tx), clinic, clock.GetUtcNow(), configuration, environment);
        });

    private static Task<ClinicSiteView> Publish(
        HttpContext http, ClinicData data, TimeProvider clock, IConfiguration configuration, IWebHostEnvironment environment) =>
        ChangePublication(http, data, clock, configuration, environment, false);

    private static Task<ClinicSiteView> Rollback(
        HttpContext http, ClinicData data, TimeProvider clock, IConfiguration configuration, IWebHostEnvironment environment) =>
        ChangePublication(http, data, clock, configuration, environment, true);

    private static Task<ClinicSiteView> ChangePublication(
        HttpContext http, ClinicData data, TimeProvider clock, IConfiguration configuration,
        IHostEnvironment environment, bool rollback) =>
        data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var now = clock.GetUtcNow();
            var site = await FindSite(db, clinic, tx);
            if (site is null || !CurrentProof(site.Hostname, clinic, site.VerifiedAt, site.ReleasedAt, now, configuration, environment, site.Managed))
            {
                throw SiteNotReady();
            }
            var subscription = await BillingEndpoints.Get(db, clinic, tx);
            if (!CanPublish(site.Hostname, clinic, site.LegacyEntitled, site.ReleasedAt, now, configuration, environment, subscription))
            {
                throw ApiException.Conflict("site_not_entitled", "Ative o adicional Site antes de publicar.");
            }

            var changed = await db.ExecuteAsync("""
                UPDATE odonto.clinic_sites SET
                    published=CASE WHEN @rollback THEN previous_publication ELSE draft END,
                    previous_publication=published, published_at=@now
                WHERE clinic_id=@clinic
                  AND (CASE WHEN @rollback THEN previous_publication ELSE draft END) IS NOT NULL
                """, new { clinic, rollback, now }, tx);
            if (changed == 0)
            {
                throw SiteNotReady();
            }
            await Audit.AddAsync(db, tx, actor, rollback ? "site.publication.restored" : "site.published");
            return await View(db, tx, await ReadSite(db, clinic, tx), clinic, now, configuration, environment);
        });

    private static ApiException SiteNotReady() =>
        ApiException.Conflict("site_not_ready", "Verifique o domínio e a revisão antes de publicar.");

    private static async Task<ClinicSiteView> Bind(
        Guid clinicId, SiteHost input, HttpContext http, SessionAccess access, IConfiguration configuration,
        NpgsqlDataSource database, TimeProvider clock, IWebHostEnvironment environment)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("operator");
        return await BindSite(clinicId, Hostname(input.Hostname), input.Verified, actor, http,
            configuration, database, clock, environment, demo: false);
    }

    private static async Task<ClinicSiteView> BindDemo(
        DemoDomainInput input, HttpContext http, SessionAccess access, IConfiguration configuration,
        NpgsqlDataSource database, TimeProvider clock, IWebHostEnvironment environment)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("admin");
        var clinic = actor.RequireClinic();
        var host = Hostname(input.Hostname);
        if (host != DemoHostname(clinic, configuration))
        {
            throw ApiException.Invalid("invalid_demo_hostname", "Informe o domínio reservado para esta demonstração.");
        }

        return await BindSite(clinic, host, true, actor, http, configuration, database, clock, environment, demo: true);
    }

    private static async Task<IResult> DetachDemo(HttpContext http, SessionAccess access, NpgsqlDataSource database,
        IConfiguration configuration, TimeProvider clock)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("admin");
        var clinic = actor.RequireClinic();
        var host = DemoHostname(clinic, configuration);
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        await RequireActiveDemo(db, tx, clinic, clock);
        await DomainExits.RequireNoPending(db, tx, clinic);
        var changed = await db.ExecuteAsync("""
            UPDATE odonto.clinic_sites SET hostname=NULL,verified_at=NULL,published=NULL,
                previous_publication=NULL,published_at=NULL,legacy_entitled_hostname=NULL
            WHERE clinic_id=@clinic AND hostname=@host
            """, new { clinic, host }, tx);
        if (changed != 0)
        {
            await Audit.AddAsync(db, tx, actor, "site.hostname.detached", clinic);
        }

        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.NoContent();
    }

    internal static string DemoHostname(Guid clinic, IConfiguration configuration) =>
        Demonstration.IsConfiguredClinic(configuration, clinic) && configuration["App:DemoSiteHostname"] is { Length: > 0 } host
            ? host : throw ApiException.NotFound();

    private static async Task RequireActiveDemo(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinic, TimeProvider clock)
    {
        var subscription = await BillingEndpoints.Get(db, clinic, tx, locked: true);
        if (!BillingEndpoints.HasActiveDemonstration(subscription, clock.GetUtcNow()))
        {
            throw ApiException.NotFound();
        }
    }

    private static async Task<ClinicSiteView> BindSite(Guid clinicId, string host, bool verified, Actor actor,
        HttpContext http, IConfiguration configuration, NpgsqlDataSource database, TimeProvider clock,
        IWebHostEnvironment environment, bool demo)
    {
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        if (demo)
        {
            await RequireActiveDemo(db, tx, clinicId, clock);
        }
        else
        {
            await BillingEndpoints.RequireOperational(db, tx, clinicId, clock);
        }
        await DomainExits.RequireNoPending(db, tx, clinicId);
        var now = clock.GetUtcNow();
        if (verified)
        {
            await DomainOnboarding.RequireVerifiedRequest(db, tx, clinicId, host, now);
            var releasedAt = await db.QuerySingleAsync<DateTime?>(
                "SELECT max(completed_at) FROM odonto.domain_exits WHERE hostname=@host", new { host }, tx);
            if (!ApprovedFor(host, clinicId, configuration["App:VerifiedSiteHosts"], environment.IsDevelopment(), now, releasedAt))
            {
                throw ApiException.Conflict("site_not_verified", "A operação precisa apresentar prova vigente de DNS e TLS para este hostname.");
            }
            await BillingEndpoints.RequirePaidAction(db, tx, clinicId);
        }
        if (!verified && await FindSite(db, clinicId, tx) is { PublishedAt: not null } current &&
            current.Hostname != host && CurrentProof(current.Hostname, clinicId, current.VerifiedAt, current.ReleasedAt, now, configuration, environment, current.Managed))
        {
            throw ApiException.Conflict("site_replacement_unverified", "Verifique o novo domínio antes de substituir o site publicado.");
        }

        try
        {
            await db.ExecuteAsync("""
                INSERT INTO odonto.clinic_sites (clinic_id,hostname,verified_at)
                VALUES (@clinicId,@host,@verifiedAt)
                ON CONFLICT (clinic_id) DO UPDATE SET
                  hostname=excluded.hostname, verified_at=excluded.verified_at,
                  published=CASE WHEN odonto.clinic_sites.hostname=excluded.hostname THEN odonto.clinic_sites.published END,
                  previous_publication=CASE WHEN odonto.clinic_sites.hostname=excluded.hostname THEN odonto.clinic_sites.previous_publication END,
                  published_at=CASE WHEN odonto.clinic_sites.hostname=excluded.hostname THEN odonto.clinic_sites.published_at END,
                  legacy_entitled_hostname=CASE WHEN odonto.clinic_sites.hostname=excluded.hostname
                    THEN odonto.clinic_sites.legacy_entitled_hostname END
                """, new { clinicId, host, verifiedAt = verified ? (DateTimeOffset?)now : null }, tx);
        }
        catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw ApiException.Conflict("hostname_in_use", "O hostname já está vinculado.");
        }

        await Audit.AddAsync(db, tx, actor, "site.hostname.changed", clinicId, clinicId);
        var result = await View(db, tx, await ReadSite(db, clinicId, tx), clinicId, now, configuration, environment);
        await tx.CommitAsync(http.RequestAborted);
        return result;
    }

    private static async Task<IResult> Pause(
        Guid clinicId, HttpContext http, SessionAccess access, NpgsqlDataSource database)
    {
        var actor = await access.RequireAsync(http);
        actor.RequireRole("operator");
        await using var db = await database.OpenConnectionAsync(http.RequestAborted);
        await using var tx = await db.BeginTransactionAsync(http.RequestAborted);
        await BillingEndpoints.Get(db, clinicId, tx, locked: true);
        var changed = await db.ExecuteAsync("""
            UPDATE odonto.clinic_sites SET verified_at=NULL
            WHERE clinic_id=@clinicId AND verified_at IS NOT NULL
            """, new { clinicId }, tx);
        if (changed != 0)
        {
            await Audit.AddAsync(db, tx, actor, "site.paused", clinicId, clinicId);
        }
        await tx.CommitAsync(http.RequestAborted);
        return TypedResults.NoContent();
    }

    private static async Task<SiteRow> ReadSite(NpgsqlConnection db, Guid clinic, NpgsqlTransaction? tx) =>
        await FindSite(db, clinic, tx) ?? throw ApiException.NotFound();

    private static Task<SiteRow?> FindSite(NpgsqlConnection db, Guid clinic, NpgsqlTransaction? tx) =>
        db.QuerySingleOrDefaultAsync<SiteRow>("""
            SELECT s.hostname, s.verified_at AS "VerifiedAt", s.draft::text AS Draft, s.published_at AS "PublishedAt",
                (SELECT max(completed_at) FROM odonto.domain_exits e WHERE e.hostname=s.hostname) AS "ReleasedAt",
                COALESCE(s.hostname=s.legacy_entitled_hostname,FALSE) AS "LegacyEntitled",
                COALESCE(m.verified_at=s.verified_at,FALSE) AS "Managed"
            FROM odonto.clinic_sites s
            LEFT JOIN odonto.managed_site_hosts m ON m.hostname=s.hostname AND m.clinic_id=s.clinic_id
            WHERE s.clinic_id=@clinic
            """, new { clinic }, tx);

    internal static async Task<bool> IsVerifiedBinding(NpgsqlConnection db, Guid clinic, string host,
        DateTimeOffset now, IConfiguration configuration, IHostEnvironment environment)
    {
        var row = await FindSite(db, clinic, null);
        return row?.Hostname == host &&
            CurrentProof(host, clinic, row.VerifiedAt, row.ReleasedAt, now, configuration, environment, row.Managed);
    }

    private static async Task<ClinicSiteView> View(
        NpgsqlConnection db, NpgsqlTransaction? tx, SiteRow row, Guid clinic, DateTimeOffset now,
        IConfiguration configuration, IHostEnvironment environment)
    {
        var verified = CurrentProof(row.Hostname, clinic, row.VerifiedAt, row.ReleasedAt, now, configuration, environment, row.Managed);
        var subscription = await BillingEndpoints.Get(db, clinic, tx);
        var allowed = CanPublish(row.Hostname, clinic, row.LegacyEntitled, row.ReleasedAt, now, configuration, environment, subscription);
        return new ClinicSiteView(row.Hostname, verified, verified && allowed ? row.PublishedAt : null,
            row.Draft is null ? null : JsonSerializer.Deserialize<ClinicSiteContent>(row.Draft, Json), allowed);
    }

    internal static bool CanPublish(string? host, Guid clinic, bool legacy, DateTime? releasedAt, DateTimeOffset now,
        IConfiguration configuration, IHostEnvironment environment, BillingEndpoints.Subscription subscription) =>
        (legacy && releasedAt is null) ||
        (environment.IsDevelopment() && host is not null &&
            ApprovedFor(host, clinic, configuration["App:AssistedSiteHosts"], true, now, releasedAt)) ||
        (host is not null && (subscription.CouponCode == "CORTESIA30" || host == configuration["App:DemoSiteHostname"]) &&
            Demonstration.IsConfiguredClinic(configuration, clinic) && BillingEndpoints.HasActiveDemonstration(subscription, now)) ||
        (Checkout.Mode(environment, configuration) != "disabled" && BillingEndpoints.HasPaidSite(subscription, now));

    internal static ClinicSiteContent Normalize(ClinicSiteContent content)
    {
        var contact = Input.Optional(content.Phone, "telefone", 16);
        if (contact is not null && (contact.Length < 9 || contact[0] != '+' || contact[1] == '0' ||
                !contact.Skip(1).All(char.IsAsciiDigit)))
        {
            throw ApiException.Invalid("invalid_phone", "Informe um telefone no formato internacional.");
        }
        if (content.Layout is not ("clareza" or "essencial"))
        {
            throw ApiException.Invalid("invalid_layout", "Selecione um layout disponível.");
        }
        var hidden = content.HiddenSections ?? [];
        if (hidden.Length > 4 || hidden.Distinct(StringComparer.Ordinal).Count() != hidden.Length ||
            hidden.Any(section => section is not ("intro" or "services" or "address" or "phone")))
        {
            throw ApiException.Invalid("invalid_site_sections", "Confira as seções do site.");
        }
        return new ClinicSiteContent(Input.Required(content.Name, "nome", 120),
            Input.Required(content.Intro, "apresentação", 600), content.Layout, contact,
            Input.Optional(content.Address, "endereço", 220), Input.Optional(content.Services, "serviços", 850), hidden.Length == 0 ? null : hidden);
    }

    private sealed record SiteRow(string? Hostname, DateTime? VerifiedAt, string? Draft, DateTime? PublishedAt, DateTime? ReleasedAt,
        bool LegacyEntitled, bool Managed);
    private sealed record PublishedRow(Guid ClinicId, string Json, DateTime? VerifiedAt, DateTime? ReleasedAt, bool LegacyEntitled, bool Managed);
}

internal sealed record ClinicSiteContent(string? Name, string? Intro, string? Layout, string? Phone, string? Address, string? Services,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    string[]? HiddenSections = null);
internal sealed record PublishedClinicSite(string Hostname, ClinicSiteContent Content);
internal sealed record ClinicSiteView(string? Hostname, bool Verified, DateTime? PublishedAt, ClinicSiteContent? Draft,
    bool PublicationAllowed);
internal sealed record SiteHost(string? Hostname, bool Verified);
internal sealed record DemoDomainInput(string? Hostname);
