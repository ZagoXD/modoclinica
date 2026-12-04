using Microsoft.AspNetCore.Http;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class ApiExceptionTests
{
    [Fact]
    public void NotFoundDoesNotIdentifyTheResource()
    {
        var error = ApiException.NotFound();

        Assert.Equal(404, error.Status);
        Assert.Equal("not_found", error.Code);
        Assert.Equal("Recurso não encontrado.", error.Message);
    }

    [Fact]
    public async Task UnexpectedExceptionIsLeftToTheHostErrorHandler()
    {
        var context = new DefaultHttpContext();
        var handled = await new ApiExceptionHandler().TryHandleAsync(
            context, new InvalidOperationException("Falha inesperada"), CancellationToken.None);

        Assert.False(handled);
        Assert.False(context.Response.HasStarted);
    }
}
