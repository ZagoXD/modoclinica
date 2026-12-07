using System.Net.Http.Json;
using System.Net.Mail;

namespace Odonto.Api.Messaging;

internal interface IMailTransport
{
    Task Send(Guid id, string recipient, string subject, string body, CancellationToken cancellationToken);
}

internal sealed class MailpitTransport(string host, int port) : IMailTransport
{
    public async Task Send(Guid id, string recipient, string subject, string body, CancellationToken cancellationToken)
    {
        using var client = new SmtpClient(host, port);
        using var message = new MailMessage(
            new MailAddress("acesso@modoclinica.example.test", "Modo Clínica"), new MailAddress(recipient))
        {
            Subject = subject,
            Body = body
        };
        await client.SendMailAsync(message, cancellationToken);
    }
}

internal sealed class LettermintTransport(IHttpClientFactory clients, string token, string sender, string? recipientDomain = null) : IMailTransport
{
    public async Task Send(Guid id, string recipient, string subject, string body, CancellationToken cancellationToken)
    {
        if (recipientDomain is not null &&
            (!MailAddress.TryCreate(recipient, out var address) || address.Address != recipient ||
             !string.Equals(address.Host, recipientDomain, StringComparison.OrdinalIgnoreCase)))
        {
            throw new InvalidOperationException("Destinatário fora do domínio de homologação.");
        }

        using var client = clients.CreateClient("lettermint");
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.lettermint.co/v1/send")
        {
            Content = JsonContent.Create(new
            {
                from = sender,
                to = new[] { recipient },
                subject,
                text = body,
                metadata = new { outbox_id = id.ToString("N") },
                settings = new { track_opens = false, track_clicks = false }
            })
        };
        request.Headers.Add("x-lettermint-token", token);
        request.Headers.Add("Idempotency-Key", $"modo-clinica/{id:D}");
        using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        response.EnsureSuccessStatusCode();
    }
}

internal static class MailRegistration
{
    internal static void AddTransactionalMail(this WebApplicationBuilder builder)
    {
        var config = builder.Configuration;
        switch (config["Mail:Provider"])
        {
            case null or "" when builder.Environment.IsDevelopment() && config["Mail:Host"] is { Length: > 0 } host:
                builder.Services.AddSingleton<IMailTransport>(new MailpitTransport(host, config.GetValue("Mail:Port", 1025)));
                break;
            case "lettermint":
                var token = config["Mail:LettermintProjectToken"];
                var sender = config["Mail:From"];
                if (string.IsNullOrWhiteSpace(token) || sender is null || !MailAddress.TryCreate(sender, out _))
                {
                    throw new InvalidOperationException("Configure Mail:LettermintProjectToken e Mail:From.");
                }

                if (!Uri.TryCreate(config["App:PublicOrigin"], UriKind.Absolute, out var origin) ||
                    origin.Scheme != Uri.UriSchemeHttps || origin.UserInfo.Length != 0 ||
                    origin.AbsoluteUri != origin.GetLeftPart(UriPartial.Authority) + "/")
                {
                    throw new InvalidOperationException("Configure App:PublicOrigin com a origem HTTPS pública.");
                }

                builder.Services.AddHttpClient("lettermint")
                    .RedactLoggedHeaders(["x-lettermint-token"])
                    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
                builder.Services.AddSingleton<IMailTransport>(services =>
                    new LettermintTransport(services.GetRequiredService<IHttpClientFactory>(), token, sender, config["Mail:RecipientDomain"]));
                break;
            case null or "":
                return;
            default:
                throw new InvalidOperationException("Provedor de e-mail desconhecido.");
        }

        builder.Services.AddHostedService<MailWorker>();
    }
}
