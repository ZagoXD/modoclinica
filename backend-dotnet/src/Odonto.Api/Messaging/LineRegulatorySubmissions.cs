using Dapper;
using Microsoft.AspNetCore.Http.Features;
using Npgsql;
using Odonto.Api.Billing;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Messaging;

internal static class LineRegulatorySubmissions
{
    private const int FileLimit = 1024 * 1024;
    private const int RequestLimit = 3 * 1024 * 1024;
    private const string Columns = """state,bundle_sid AS "BundleSid",valid_until AS "ValidUntil",address_sid AS "AddressSid" """;

    internal static void Map(RouteGroupBuilder api)
    {
        var order = api.MapGroup("/clinic/whatsapp/line-orders/{id:guid}/regulatory");
        order.MapGet("", Read).Produces<RegulatoryView>();
        order.MapGet("/requirements", Requirements).Produces<TwilioRegulatory.DocumentRequirement[]>();
        order.MapPost("", Submit).Accepts<LineRegulatoryUpload>("multipart/form-data").Produces<RegulatoryView>()
            .RequireRateLimiting("identity");
        order.MapPost("/refresh", Refresh).Produces<RegulatoryView>().RequireRateLimiting("identity");
    }

    private static Task<RegulatoryView> Read(Guid id, HttpContext http, ClinicData data, TwilioRegulatory provider) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            await RequireOrder(db, null, clinic, id);
            var current = await Find(db, null, clinic, id);
            return View(current, provider.Enabled(clinic));
        });

    private static Task<TwilioRegulatory.DocumentRequirement[]> Requirements(Guid id, HttpContext http,
        ClinicData data, TwilioRegulatory provider) => data.Read(http, async (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            await RequireOrder(db, null, clinic, id);
            return (await provider.Requirements(clinic, http.RequestAborted)).Documents;
        });

    private static async Task<RegulatoryView> Submit(Guid id, HttpContext http, ClinicData data,
        NpgsqlDataSource source, TwilioRegulatory provider, TimeProvider clock)
    {
        var token = http.RequestAborted;
        var submission = await data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            await RequireOrder(db, tx, clinic, id);
            await BillingEndpoints.RequirePaidAction(db, tx, clinic);
            var current = await Find(db, tx, clinic, id);
            if (current is not null && current.State != "rejected")
            {
                return new Prepared(clinic, current, null, null);
            }

            var form = await ReadForm(http);
            var regulation = await provider.Requirements(clinic, token);
            var details = await Validate(form, regulation, token);
            var now = clock.GetUtcNow();
            await db.ExecuteAsync("""
                INSERT INTO odonto.line_regulatory_submissions (order_id,clinic_id,state,submitted_at,updated_at)
                VALUES (@id,@clinic,'submitting',@now,@now)
                ON CONFLICT (order_id) DO UPDATE SET state='submitting',bundle_sid=NULL,
                    valid_until=NULL,address_sid=NULL,submitted_at=@now,updated_at=@now
                """, new { id, clinic, now }, tx);
            await Audit.AddAsync(db, tx, actor, "whatsapp.line.regulatory_submitted", id, clinic);
            return new Prepared(clinic, null, regulation, details);
        });
        if (submission.Existing is { } existing)
        {
            return View(existing, true);
        }

        var clinic = submission.Clinic;
        var details = submission.Details!;
        await using var resultDb = await source.OpenConnectionAsync(CancellationToken.None);
        string? bundle = null;
        try
        {
            bundle = await provider.CreateBundle(clinic, id, submission.Regulation!, details.Fiscal.BillingEmail, token);
            await Save(resultDb, clinic, id, bundle, "submitting", null, clock);
            var address = await provider.RegisterAddress(clinic, details.Fiscal.LegalName, details.Street,
                details.City, details.State, details.Postal, token);
            await resultDb.ExecuteAsync("""
                UPDATE odonto.line_regulatory_submissions SET address_sid=@address WHERE order_id=@id AND clinic_id=@clinic
                """, new { address, id, clinic });
            await provider.AssignEndUser(clinic, id, bundle,
                Attributes(submission.Regulation!.Fields, details, address), token);
            foreach (var document in details.Proofs)
            {
                await provider.UploadDocument(clinic, id, bundle, document.Option,
                    Attributes(document.Option.Fields, details, address), document.File, token);
            }

            var state = await provider.Submit(clinic, bundle, token);
            await Save(resultDb, clinic, id, bundle, state.State, state.ValidUntil, clock);
            return View(new(state.State, bundle, state.ValidUntil?.UtcDateTime), true);
        }
        catch (Exception error) when (error is ApiException or OperationCanceledException or InvalidOperationException or
            System.Text.Json.JsonException or KeyNotFoundException or FormatException)
        {
            await Save(resultDb, clinic, id, bundle, "review", null, clock);
            return View(new("review", bundle, null), true);
        }
    }

    private static Task<RegulatoryView> Refresh(Guid id, HttpContext http, ClinicData data, TwilioRegulatory provider,
        TimeProvider clock) => data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            await RequireOrder(db, tx, clinic, id);
            var current = await Find(db, tx, clinic, id);
            if (current?.BundleSid is not { } bundle || current.State is "submitting" or "rejected")
            {
                return View(current, provider.Enabled(clinic));
            }

            var status = await provider.Review(clinic, bundle, http.RequestAborted);
            await Save(db, clinic, id, bundle, status.State, status.ValidUntil, clock, tx);
            return View(new(status.State, bundle, status.ValidUntil?.UtcDateTime), true);
        });

    private static async Task RequireOrder(NpgsqlConnection db, NpgsqlTransaction? tx, Guid clinic, Guid id)
    {
        if (!await db.QuerySingleAsync<bool>("""
            SELECT EXISTS(SELECT 1 FROM odonto.phone_line_orders WHERE id=@id AND clinic_id=@clinic AND state<>'released')
            """, new { id, clinic }, tx))
        {
            throw ApiException.NotFound();
        }
    }

    private static Task<Stored?> Find(NpgsqlConnection db, NpgsqlTransaction? tx, Guid clinic, Guid id) =>
        db.QuerySingleOrDefaultAsync<Stored>("SELECT " + Columns + " FROM odonto.line_regulatory_submissions " +
            "WHERE order_id=@id AND clinic_id=@clinic", new { id, clinic }, tx);

    internal static async Task<RegulatoryApproval> RequireApproved(NpgsqlConnection db, NpgsqlTransaction tx, Guid clinic,
        Guid id, TwilioRegulatory provider, TimeProvider clock, CancellationToken token)
    {
        var current = await Find(db, tx, clinic, id);
        if (current?.BundleSid is not { } bundle || current.AddressSid is not { } address ||
            await provider.Review(clinic, bundle, token) is not { State: "approved" } status ||
            status.ValidUntil <= clock.GetUtcNow())
        {
            throw ApiException.Conflict("line_regulatory_approval_required", "Aguarde a aprovação vigente dos documentos pela Twilio.");
        }
        return new(bundle, address);
    }

    private static Task<int> Save(NpgsqlConnection db, Guid clinic, Guid id, string? bundle, string state,
        DateTimeOffset? valid, TimeProvider clock, NpgsqlTransaction? tx = null) =>
        db.ExecuteAsync("""
            UPDATE odonto.line_regulatory_submissions SET state=@state,bundle_sid=@bundle,valid_until=@valid,
                updated_at=@now WHERE order_id=@id AND clinic_id=@clinic
            """, new { id, clinic, bundle, state, valid, now = clock.GetUtcNow() }, tx);

    private static RegulatoryView View(Stored? current, bool enabled) =>
        new(enabled, current?.State ?? "awaiting_documents", current?.ValidUntil);

    private static async Task<IFormCollection> ReadForm(HttpContext http)
    {
        if (!http.Request.HasFormContentType)
        {
            throw InvalidDocuments();
        }

        var limit = http.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (limit is { IsReadOnly: false })
        {
            limit.MaxRequestBodySize = RequestLimit;
        }
        http.Features.Set<IFormFeature>(new FormFeature(http.Request, new FormOptions
        {
            MemoryBufferThreshold = RequestLimit,
            MultipartBodyLengthLimit = FileLimit,
            ValueLengthLimit = 1024,
            ValueCountLimit = 12
        }));
        try
        {
            return await http.Request.ReadFormAsync(http.RequestAborted);
        }
        catch (InvalidDataException)
        {
            throw InvalidDocuments();
        }
    }

    private static async Task<Documents> Validate(IFormCollection form, TwilioRegulatory.Regulation regulation, CancellationToken token)
    {
        if (form["consent"] != "1" || form.Files.Count != regulation.Documents.Length ||
            regulation.Documents.Length is < 1 or > 2)
        {
            throw InvalidDocuments();
        }
        var fiscal = BillingProfiles.Normalize(new(form["legalName"].ToString(), form["email"].ToString(),
            "cnpj", form["taxId"].ToString()));
        var documents = new List<Document>();
        for (var i = 0; i < regulation.Documents.Length; i++)
        {
            var option = regulation.Documents[i].Options.SingleOrDefault(
                candidate => candidate.Type == form["type" + i.ToString()].ToString()) ?? throw InvalidDocuments();
            var file = form.Files.GetFile("document" + i.ToString()) ?? throw InvalidDocuments();
            await ValidateFile(file, token);
            documents.Add(new(option, file));
        }

        var details = new Documents(fiscal, Required(form, "street", 120), Required(form, "city", 80),
            Required(form, "state", 2), Required(form, "postal", 9), documents);
        _ = Attributes(regulation.Fields.Concat(documents.SelectMany(item => item.Option.Fields)).Distinct(), details, "");
        return details;
    }

    private static string Required(IFormCollection form, string field, int max) => Input.Required(form[field].ToString(), field, max);

    internal static async Task ValidateFile(IFormFile file, CancellationToken token)
    {
        if (file.Length is < 8 or > FileLimit)
        {
            throw InvalidDocuments();
        }
        using var stream = file.OpenReadStream();
        var header = new byte[8];
        await stream.ReadExactlyAsync(header, token);
        var content = file.ContentType switch
        {
            "application/pdf" => header.AsSpan().StartsWith("%PDF-"u8),
            "image/png" => header.AsSpan().SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }),
            "image/jpeg" => header.AsSpan().StartsWith(new byte[] { 255, 216, 255 }),
            _ => false
        };
        if (!content)
        {
            throw InvalidDocuments();
        }
    }

    private static Dictionary<string, object> Attributes(IEnumerable<string> fields, Documents details, string address) =>
        fields.ToDictionary(field => field, field => (object)(field switch
        {
            "business_name" => details.Fiscal.LegalName,
            "business_registration_number" or "tax_id" => details.Fiscal.TaxId,
            "address_sids" or "business_address_sids" => new[] { address },
            "business_address" => details.Street,
            _ => throw ApiException.Conflict("regulatory_requirement_unsupported", "A operação precisa conferir os requisitos da Twilio para esta linha.")
        }));

    private static ApiException InvalidDocuments() => ApiException.Invalid("invalid_regulatory_documents",
        "Envie os comprovantes solicitados em PDF, PNG ou JPEG, com até 1 MiB por arquivo.");

    private sealed record Stored(string State, string? BundleSid, DateTime? ValidUntil, string? AddressSid = null);
    internal sealed record RegulatoryApproval(string Bundle, string Address);
    private sealed record Document(TwilioRegulatory.DocumentOption Option, IFormFile File);
    private sealed record Documents(BillingProfile Fiscal, string Street, string City, string State, string Postal, List<Document> Proofs);
    private sealed record Prepared(Guid Clinic, Stored? Existing, TwilioRegulatory.Regulation? Regulation, Documents? Details);
    internal sealed record RegulatoryView(bool Enabled, string State, DateTime? ValidUntil);
    internal sealed record LineRegulatoryUpload(string LegalName, string Email, string TaxId, string Street, string City,
        string State, string Postal, string Consent, string Type0, IFormFile Document0, string? Type1, IFormFile? Document1);
}
