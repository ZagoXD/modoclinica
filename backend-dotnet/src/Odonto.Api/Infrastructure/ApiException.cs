using Microsoft.AspNetCore.Diagnostics;

namespace Odonto.Api.Infrastructure;

public sealed class ApiException(int status, string code, string title) : Exception(title)
{
    public int Status { get; } = status;
    public string Code { get; } = code;

    public static ApiException Invalid(string code, string title) => new(400, code, title);
    public static ApiException Unauthorized() => new(401, "unauthenticated", "Sessão não autenticada.");
    public static ApiException Forbidden() => new(403, "forbidden", "Ação não permitida.");
    public static ApiException NotFound() => new(404, "not_found", "Recurso não encontrado.");
    public static ApiException Conflict(string code, string title) => new(409, code, title);
}

internal sealed class ApiExceptionHandler : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(
        HttpContext context, Exception exception, CancellationToken cancellationToken)
    {
        if (exception is not ApiException problem)
        {
            return false;
        }

        await Results.Problem(statusCode: problem.Status, title: problem.Message,
            extensions: new Dictionary<string, object?> { ["code"] = problem.Code })
            .ExecuteAsync(context);
        return true;
    }
}
