using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Odonto.Api.Messaging;
using Xunit;

namespace Odonto.Tests;

public sealed class MailTransportTests
{
    [Fact]
    public async Task LettermintSendsPlainTextWithStableIdempotencyKey()
    {
        var id = Guid.NewGuid();
        const string body = "Acesse https://example.test/redefinir-senha#token=sintetico";
        var attempts = 0;
        using var handler = new TestHandler(async (request, cancellationToken) =>
        {
            attempts++;
            Assert.Equal(HttpMethod.Post, request.Method);
            Assert.Equal("https://api.lettermint.co/v1/send", request.RequestUri!.AbsoluteUri);
            Assert.Equal("lm_sintetico", Assert.Single(request.Headers.GetValues("x-lettermint-token")));
            Assert.Null(request.Headers.Authorization);
            Assert.Equal($"modo-clinica/{id:D}", Assert.Single(request.Headers.GetValues("Idempotency-Key")));
            using var json = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(cancellationToken));
            var payload = json.RootElement;
            Assert.Equal("Modo Clínica <acesso@example.test>", payload.GetProperty("from").GetString());
            Assert.Equal("entrega@example.test", payload.GetProperty("to")[0].GetString());
            Assert.Equal("Redefina sua senha", payload.GetProperty("subject").GetString());
            Assert.Equal(body, payload.GetProperty("text").GetString());
            Assert.Equal(id.ToString("N"), payload.GetProperty("metadata").GetProperty("outbox_id").GetString());
            var settings = payload.GetProperty("settings");
            Assert.False(settings.GetProperty("track_opens").GetBoolean());
            Assert.False(settings.GetProperty("track_clicks").GetBoolean());
            Assert.False(payload.TryGetProperty("template", out _));
            return new HttpResponseMessage(attempts == 1 ? HttpStatusCode.ServiceUnavailable : HttpStatusCode.OK);
        });
        var transport = new LettermintTransport(handler, "lm_sintetico", "Modo Clínica <acesso@example.test>", "example.test");

        var error = await Assert.ThrowsAsync<HttpRequestException>(() =>
            transport.Send(id, "entrega@example.test", "Redefina sua senha", body, CancellationToken.None));
        Assert.Equal(HttpStatusCode.ServiceUnavailable, error.StatusCode);
        await transport.Send(id, "entrega@example.test", "Redefina sua senha", body, CancellationToken.None);
        Assert.Equal(2, attempts);
    }

    [Theory]
    [InlineData("paciente@example.test")]
    [InlineData("paciente@lettermint.dev.example.test")]
    [InlineData("Paciente QA <ok@lettermint.dev>")]
    [InlineData("endereço-inválido")]
    public async Task LettermintBlocksRecipientsOutsideTheTestDomainBeforeCallingTheProvider(string recipient)
    {
        using var handler = new TestHandler((_, _) => throw new InvalidOperationException("HTTP unexpectedly called."));
        var transport = new LettermintTransport(handler, "lm_sintetico", "acesso@example.test", "lettermint.dev");
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            transport.Send(Guid.NewGuid(), recipient, "Convite", "Mensagem", CancellationToken.None));
        Assert.Equal("Destinatário fora do domínio de homologação.", error.Message);
    }

    [Fact]
    public async Task LettermintCanSendToNormalRecipientsWhenTheTestDomainIsUnset()
    {
        using var handler = new TestHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)));
        var transport = new LettermintTransport(handler, "lm_sintetico", "acesso@example.test");
        await transport.Send(Guid.NewGuid(), "paciente@example.test", "Convite", "Mensagem", CancellationToken.None);
    }

    [Theory]
    [InlineData("Development", "mailpit", null, typeof(MailpitTransport))]
    [InlineData("Development", "", null, null)]
    [InlineData("Production", "mailpit", null, null)]
    [InlineData("Production", "mailpit", "lettermint", typeof(LettermintTransport))]
    public void RegistersTransportInTheExpectedEnvironment(string environment, string host, string? provider, Type? expected)
    {
        var builder = Builder(environment);
        builder.Configuration["Mail:Host"] = host;
        builder.Configuration["Mail:Provider"] = provider;
        builder.AddTransactionalMail();
        using var services = builder.Services.BuildServiceProvider();
        Assert.Equal(expected, services.GetService<IMailTransport>()?.GetType());
    }

    [Theory]
    [InlineData("lettermint", "", "acesso@example.test", "https://example.test", "Mail:LettermintProjectToken")]
    [InlineData("lettermint", "lm_sintetico", null, "https://example.test", "Mail:From")]
    [InlineData("lettermint", "lm_sintetico", "remetente-invalido", "https://example.test", "Mail:From")]
    [InlineData("lettermint", "lm_sintetico", "acesso@example.test", null, "App:PublicOrigin")]
    [InlineData("lettermint", "lm_sintetico", "acesso@example.test", "http://example.test", "App:PublicOrigin")]
    [InlineData("lettermint", "lm_sintetico", "acesso@example.test", "https://user@example.test", "App:PublicOrigin")]
    [InlineData("lettermint", "lm_sintetico", "acesso@example.test", "https://example.test/painel", "App:PublicOrigin")]
    [InlineData("outro", "lm_sintetico", "acesso@example.test", "https://example.test", "desconhecido")]
    public void RejectsBadTransportSettings(string provider, string key, string? from, string? origin, string expected)
    {
        var builder = Builder("Production");
        builder.Configuration["Mail:Provider"] = provider;
        builder.Configuration["Mail:LettermintProjectToken"] = key;
        builder.Configuration["Mail:From"] = from;
        builder.Configuration["App:PublicOrigin"] = origin;

        Assert.Contains(expected, Assert.Throws<InvalidOperationException>(builder.AddTransactionalMail).Message);
    }

    private static WebApplicationBuilder Builder(string environment)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration["Mail:LettermintProjectToken"] = "lm_sintetico";
        builder.Configuration["Mail:From"] = "acesso@example.test";
        builder.Configuration["App:PublicOrigin"] = "https://example.test";
        return builder;
    }

    private sealed class TestHandler(
        Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> respond) : HttpMessageHandler, IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            respond(request, cancellationToken);
    }
}
