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
    public async Task ResendSendsPlainTextWithStableIdempotencyKey()
    {
        var id = Guid.NewGuid();
        const string body = "Acesse https://example.test/redefinir-senha#token=sintetico";
        var attempts = 0;
        using var handler = new TestHandler(async (request, cancellationToken) =>
        {
            attempts++;
            Assert.Equal(HttpMethod.Post, request.Method);
            Assert.Equal("https://api.resend.com/emails", request.RequestUri!.AbsoluteUri);
            Assert.Equal("Bearer", request.Headers.Authorization?.Scheme);
            Assert.Equal("re_sintetico", request.Headers.Authorization?.Parameter);
            Assert.Equal($"modo-clinica/{id:D}", Assert.Single(request.Headers.GetValues("Idempotency-Key")));
            using var json = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(cancellationToken));
            var payload = json.RootElement;
            Assert.Equal("Modo Clínica <acesso@example.test>", payload.GetProperty("from").GetString());
            Assert.Equal("entrega@example.test", payload.GetProperty("to")[0].GetString());
            Assert.Equal("Redefina sua senha", payload.GetProperty("subject").GetString());
            Assert.Equal(body, payload.GetProperty("text").GetString());
            var tag = payload.GetProperty("tags")[0];
            Assert.Equal("outbox_id", tag.GetProperty("name").GetString());
            Assert.Equal(id.ToString("N"), tag.GetProperty("value").GetString());
            Assert.False(payload.TryGetProperty("template", out _));
            return new HttpResponseMessage(attempts == 1 ? HttpStatusCode.ServiceUnavailable : HttpStatusCode.OK);
        });
        var transport = new ResendTransport(handler, "re_sintetico", "Modo Clínica <acesso@example.test>", "example.test");

        var error = await Assert.ThrowsAsync<HttpRequestException>(() =>
            transport.Send(id, "entrega@example.test", "Redefina sua senha", body, CancellationToken.None));
        Assert.Equal(HttpStatusCode.ServiceUnavailable, error.StatusCode);
        await transport.Send(id, "entrega@example.test", "Redefina sua senha", body, CancellationToken.None);
        Assert.Equal(2, attempts);
    }

    [Fact]
    public async Task ResendBlocksRecipientsOutsideTheTestDomainBeforeCallingTheProvider()
    {
        using var handler = new TestHandler((_, _) => throw new InvalidOperationException("HTTP unexpectedly called."));
        var transport = new ResendTransport(handler, "re_sintetico", "acesso@example.test", "resend.dev");
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            transport.Send(Guid.NewGuid(), "paciente@example.test", "Convite", "Mensagem", CancellationToken.None));
        Assert.Equal("Destinatário fora do domínio de homologação.", error.Message);
    }

    [Fact]
    public async Task ResendCanSendToNormalRecipientsWhenTheTestDomainIsUnset()
    {
        using var handler = new TestHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)));
        var transport = new ResendTransport(handler, "re_sintetico", "acesso@example.test");
        await transport.Send(Guid.NewGuid(), "paciente@example.test", "Convite", "Mensagem", CancellationToken.None);
    }

    [Theory]
    [InlineData("Development", "mailpit", null, typeof(MailpitTransport))]
    [InlineData("Development", "", null, null)]
    [InlineData("Production", "mailpit", null, null)]
    [InlineData("Production", "mailpit", "resend", typeof(ResendTransport))]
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
    [InlineData("resend", "", "acesso@example.test", "https://example.test", "Mail:ResendApiKey")]
    [InlineData("resend", "re_sintetico", null, "https://example.test", "Mail:From")]
    [InlineData("resend", "re_sintetico", "remetente-invalido", "https://example.test", "Mail:From")]
    [InlineData("resend", "re_sintetico", "acesso@example.test", null, "App:PublicOrigin")]
    [InlineData("resend", "re_sintetico", "acesso@example.test", "http://example.test", "App:PublicOrigin")]
    [InlineData("resend", "re_sintetico", "acesso@example.test", "https://user@example.test", "App:PublicOrigin")]
    [InlineData("resend", "re_sintetico", "acesso@example.test", "https://example.test/painel", "App:PublicOrigin")]
    [InlineData("outro", "re_sintetico", "acesso@example.test", "https://example.test", "desconhecido")]
    public void RejectsBadTransportSettings(string provider, string key, string? from, string? origin, string expected)
    {
        var builder = Builder("Production");
        builder.Configuration["Mail:Provider"] = provider;
        builder.Configuration["Mail:ResendApiKey"] = key;
        builder.Configuration["Mail:From"] = from;
        builder.Configuration["App:PublicOrigin"] = origin;

        Assert.Contains(expected, Assert.Throws<InvalidOperationException>(builder.AddTransactionalMail).Message);
    }

    private static WebApplicationBuilder Builder(string environment)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration["Mail:ResendApiKey"] = "re_sintetico";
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
