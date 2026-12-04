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
}
