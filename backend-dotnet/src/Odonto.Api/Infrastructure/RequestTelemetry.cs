using System.Diagnostics;
using System.Diagnostics.Metrics;

namespace Odonto.Api.Infrastructure;

internal sealed partial class RequestTelemetry(RequestDelegate next, ILogger<RequestTelemetry> logger)
{
    private static readonly Meter Meter = new("ModoClinica.Api");
    private static readonly Histogram<double> Duration = Meter.CreateHistogram<double>("modoclinica.request.duration", "ms");

    public async Task InvokeAsync(HttpContext context)
    {
        var started = Stopwatch.GetTimestamp();
        context.Response.OnCompleted(() =>
        {
            var milliseconds = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
            var route = (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? "unmatched";
            var status = context.Response.StatusCode;
            Duration.Record(milliseconds, new TagList { { "http.route", route }, { "http.response.status_code", status } });
            LogRequest(logger, route, status, milliseconds, context.TraceIdentifier);
            return Task.CompletedTask;
        });
        await next(context);
    }

    [LoggerMessage(Level = LogLevel.Information,
        Message = "Route {Route} completed with {StatusCode} in {DurationMs} ms. Request {RequestId}")]
    private static partial void LogRequest(
        ILogger logger, string route, int statusCode, double durationMs, string requestId);
}
