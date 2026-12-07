using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Messaging;

internal sealed class TwilioRegulatory(HttpClient client, IConfiguration configuration, IHostEnvironment environment)
{
    private const string Api = "https://numbers.twilio.com/v2/RegulatoryCompliance/";
    private const string Upload = "https://numbers-upload.twilio.com/v2/RegulatoryCompliance/SupportingDocuments";

    internal async Task<Regulation> Requirements(Guid clinic, CancellationToken token)
    {
        var data = await Send(clinic, HttpMethod.Get,
            Api + "Regulations?IsoCountry=BR&NumberType=local&EndUserType=business", null, token);
        var regulation = data.GetProperty("results").EnumerateArray().FirstOrDefault();
        if (regulation.ValueKind == JsonValueKind.Undefined)
        {
            throw Unavailable();
        }

        var requirements = regulation.GetProperty("requirements");
        var fields = requirements.GetProperty("end_user").EnumerateArray()
            .SelectMany(item => Fields(item)).Distinct().ToArray();
        var documents = requirements.GetProperty("supporting_document").EnumerateArray()
            .SelectMany(group => group.EnumerateArray())
            .Select(requirement => new DocumentRequirement(
                requirement.GetProperty("requirement_name").GetString()!,
                requirement.GetProperty("name").GetString()!,
                requirement.GetProperty("accepted_documents").EnumerateArray()
                    .Select(item => new DocumentOption(item.GetProperty("type").GetString()!,
                        item.GetProperty("name").GetString()!, Fields(item))).ToArray())).ToArray();
        return new(RegulatorySid(regulation, "RN"), fields, documents);
    }

    internal async Task<string> CreateBundle(Guid clinic, Guid order, Regulation regulation, string email, CancellationToken token) =>
        RegulatorySid(await Post(clinic, Api + "Bundles", new()
        {
            ["FriendlyName"] = order.ToString("D"),
            ["RegulationSid"] = regulation.Sid,
            ["Email"] = email
        }, token), "BU");

    internal async Task AssignEndUser(Guid clinic, Guid order, string bundle, Dictionary<string, object> attributes, CancellationToken token)
    {
        var endUser = RegulatorySid(await Post(clinic, Api + "EndUsers", new()
        {
            ["FriendlyName"] = order.ToString("D"),
            ["Type"] = "business",
            ["Attributes"] = JsonSerializer.Serialize(attributes)
        }, token), "IT");
        await Assign(clinic, bundle, endUser, token);
    }

    internal async Task UploadDocument(Guid clinic, Guid order, string bundle, DocumentOption option,
        Dictionary<string, object> attributes, IFormFile file, CancellationToken token)
    {
        using var content = new MultipartFormDataContent();
        content.Add(new StringContent(order.ToString("D")), "FriendlyName");
        content.Add(new StringContent(option.Type), "Type");
        content.Add(new StringContent(JsonSerializer.Serialize(attributes)), "Attributes");
        using var fileStream = file.OpenReadStream();
        using var bytes = new StreamContent(fileStream);
        bytes.Headers.ContentType = new MediaTypeHeaderValue(file.ContentType);
        content.Add(bytes, "File", file.ContentType switch
        {
            "application/pdf" => "documento.pdf",
            "image/png" => "documento.png",
            _ => "documento.jpg"
        });
        var document = RegulatorySid(await Send(clinic, HttpMethod.Post, Upload, content, token), "RD");
        await Assign(clinic, bundle, document, token);
    }

    internal async Task<string> RegisterAddress(Guid clinic, string business, string street, string city,
        string state, string postal, CancellationToken token)
    {
        var (account, _) = Credentials(clinic);
        var record = await Post(clinic, $"https://api.twilio.com/2010-04-01/Accounts/{account}/Addresses.json", new()
        {
            ["CustomerName"] = business,
            ["Street"] = street,
            ["City"] = city,
            ["Region"] = state,
            ["PostalCode"] = postal,
            ["IsoCountry"] = "BR"
        }, token);
        return RegulatorySid(record, "AD");
    }

    internal async Task<RegulatoryStatus> Submit(Guid clinic, string bundle, CancellationToken token)
    {
        var path = Api + "Bundles/" + bundle;
        var evaluation = await Post(clinic, path + "/Evaluations", [], token);
        if (evaluation.GetProperty("status").GetString() != "compliant")
        {
            return new("rejected", null);
        }

        return Status(await Post(clinic, path, new() { ["Status"] = "pending-review" }, token));
    }

    internal async Task<RegulatoryStatus> Review(Guid clinic, string bundle, CancellationToken token) =>
        Status(await Send(clinic, HttpMethod.Get, Api + "Bundles/" + bundle, null, token));

    private static RegulatoryStatus Status(JsonElement document) => new(
        document.GetProperty("status").GetString() switch
        {
            "twilio-approved" => "approved",
            "twilio-rejected" => "rejected",
            "draft" => "review",
            _ => "checking"
        },
        document.TryGetProperty("valid_until", out var valid) && valid.ValueKind == JsonValueKind.String
            ? valid.GetDateTimeOffset() : null);

    private async Task Assign(Guid clinic, string bundle, string item, CancellationToken token) =>
        _ = await Post(clinic, Api + "Bundles/" + bundle + "/ItemAssignments", new() { ["ObjectSid"] = item }, token);

    private async Task<JsonElement> Post(Guid clinic, string url, Dictionary<string, string> data, CancellationToken token)
    {
        using var body = new FormUrlEncodedContent(data);
        return await Send(clinic, HttpMethod.Post, url, body, token);
    }

    private async Task<JsonElement> Send(Guid clinic, HttpMethod method, string url, HttpContent? body, CancellationToken token)
    {
        var (account, secret) = Credentials(clinic);
        var destination = new Uri(url);
        if (environment.IsDevelopment() && configuration.GetValue<bool>("TwilioRegulatory:UseLocalFixture"))
        {
            destination = new Uri("http://provider-fixture:8080" + destination.PathAndQuery);
        }

        using var request = new HttpRequestMessage(method, destination) { Content = body };
        request.Headers.Authorization = new AuthenticationHeaderValue("Basic",
            Convert.ToBase64String(Encoding.UTF8.GetBytes($"{account}:{secret}")));
        try
        {
            using var response = await client.SendAsync(request, token);
            if (!response.IsSuccessStatusCode)
            {
                throw Unavailable();
            }
            return await response.Content.ReadFromJsonAsync<JsonElement>(token);
        }
        catch (Exception error) when (error is HttpRequestException or JsonException ||
            (error is OperationCanceledException && !token.IsCancellationRequested))
        {
            throw Unavailable();
        }
    }

    internal bool Enabled(Guid clinic)
    {
        var prefix = $"TwilioRegulatory:Clinics:{clinic:N}";
        return IsSid(configuration[prefix + ":AccountSid"], "AC") &&
            !string.IsNullOrWhiteSpace(configuration[prefix + ":AuthToken"]);
    }

    internal bool CanBuy(Guid clinic) => Enabled(clinic) &&
        configuration.GetValue<bool>($"TwilioRegulatory:Clinics:{clinic:N}:PurchasesEnabled");

    internal async Task RequirePurchaseBudget(Guid clinic, CancellationToken token, decimal? quoted = null)
    {
        var limit = configuration.GetValue<decimal>($"TwilioRegulatory:Clinics:{clinic:N}:MaximumProviderMonthlyUsd");
        var prices = await Send(clinic, HttpMethod.Get, "https://pricing.twilio.com/v1/PhoneNumbers/Countries/BR", null, token);
        var local = prices.GetProperty("phone_number_prices").EnumerateArray()
            .FirstOrDefault(price => price.GetProperty("number_type").GetString() == "local");
        if (prices.GetProperty("price_unit").GetString() != "USD" || local.ValueKind == JsonValueKind.Undefined ||
            !decimal.TryParse(local.GetProperty("current_price").GetString(), System.Globalization.CultureInfo.InvariantCulture,
                out var monthly) || monthly <= 0 || monthly > limit || (quoted is not null && monthly != quoted))
        {
            throw ApiException.Conflict("line_cost_limit", "O valor atual da Twilio precisa de nova autorização de compra.");
        }
    }

    internal async Task<string?> FindPurchasedNumber(Guid clinic, Guid order, string number, CancellationToken token)
    {
        var result = await Send(clinic, HttpMethod.Get, PhoneNumbersPath(clinic) + "?PhoneNumber=" +
            Uri.EscapeDataString(number), null, token);
        foreach (var line in result.GetProperty("incoming_phone_numbers").EnumerateArray())
        {
            if (line.GetProperty("phone_number").GetString() == number)
            {
                return line.GetProperty("friendly_name").GetString() == order.ToString("D")
                    ? RegulatorySid(line, "PN")
                    : throw ApiException.Conflict("line_provider_owned", "O número está vinculado a outro pedido.");
            }
        }
        return null;
    }

    internal async Task<string> Buy(Guid clinic, Guid order, string number, LineRegulatorySubmissions.RegulatoryApproval approval, CancellationToken token)
    {
        var purchased = await Post(clinic, PhoneNumbersPath(clinic), new()
        {
            ["PhoneNumber"] = number,
            ["FriendlyName"] = order.ToString("D"),
            ["BundleSid"] = approval.Bundle,
            ["AddressSid"] = approval.Address,
        }, token);
        if (purchased.GetProperty("phone_number").GetString() != number)
        {
            throw Unavailable();
        }
        return RegulatorySid(purchased, "PN");
    }

    private string PhoneNumbersPath(Guid clinic) =>
        $"https://api.twilio.com/2010-04-01/Accounts/{Credentials(clinic).Account}/IncomingPhoneNumbers.json";

    private (string Account, string Secret) Credentials(Guid clinic)
    {
        var prefix = $"TwilioRegulatory:Clinics:{clinic:N}";
        var account = configuration[prefix + ":AccountSid"];
        var secret = configuration[prefix + ":AuthToken"];
        if (!IsSid(account, "AC") || string.IsNullOrWhiteSpace(secret))
        {
            throw ApiException.Conflict("regulatory_unavailable", "O cadastro regulatório da linha ainda não foi habilitado para a clínica.");
        }
        return (account!, secret);
    }

    private static string[] Fields(JsonElement item) =>
        item.GetProperty("fields").EnumerateArray().Select(field => field.GetString()!).ToArray();

    private static string RegulatorySid(JsonElement item, string prefix) =>
        item.TryGetProperty("sid", out var node) && IsSid(node.GetString(), prefix)
            ? node.GetString()! : throw Unavailable();

    private static bool IsSid(string? value, string prefix) =>
        value?.Length == 34 && value.StartsWith(prefix, StringComparison.Ordinal) &&
        value.Skip(2).All(char.IsAsciiHexDigit);

    private static ApiException Unavailable() =>
        new(503, "regulatory_provider_unavailable", "A Twilio está indisponível para a validação da linha.");

    internal sealed record Regulation(string Sid, string[] Fields, DocumentRequirement[] Documents);
    internal sealed record DocumentRequirement(string Key, string Label, DocumentOption[] Options);
    internal sealed record DocumentOption(string Type, string Label, string[] Fields);
    internal sealed record RegulatoryStatus(string State, DateTimeOffset? ValidUntil);
}
