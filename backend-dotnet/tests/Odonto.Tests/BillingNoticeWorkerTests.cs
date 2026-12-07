using System.Net;
using System.Net.Sockets;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Logging;
using Npgsql;
using Odonto.Api.Billing;
using Xunit;

namespace Odonto.Tests;

public sealed class BillingNoticeWorkerTests
{
    [Fact]
    public async Task LogsConnectionFailureAndKeepsRunning()
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        await using var database = NpgsqlDataSource.Create($"Host=127.0.0.1;Port={port};Timeout=2;SSL Mode=Disable");
        var application = WebApplication.CreateBuilder();
        var logger = new FailureLogger();
        using var worker = new BillingNoticeWorker(database, application.Environment, application.Configuration,
            TimeProvider.System, logger);

        await worker.StartAsync(deadline.Token);
        using (await listener.AcceptTcpClientAsync(deadline.Token))
        {
            // Close before the PostgreSQL startup handshake to exercise the worker's recovery path.
        }

        Assert.Contains("Billing notices temporarily unavailable", await logger.Message.Task.WaitAsync(deadline.Token));
        Assert.False(worker.ExecuteTask?.IsCompleted);
        await worker.StopAsync(deadline.Token);
    }

    private sealed class FailureLogger : ILogger<BillingNoticeWorker>
    {
        public TaskCompletionSource<string> Message { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter) => Message.TrySetResult(formatter(state, exception));
    }
}
