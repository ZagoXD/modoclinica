using System.Net;
using System.Net.Sockets;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Npgsql;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class PostgresReadinessTests
{
    [Fact]
    public async Task ReportsUnhealthyWithoutExposingConnectionDetailsWhenPostgresIsDown()
    {
        using var socket = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
        socket.Bind(new IPEndPoint(IPAddress.Loopback, 0));
        var endpoint = (IPEndPoint)socket.LocalEndPoint!;
        var settings = new NpgsqlConnectionStringBuilder
        {
            Host = endpoint.Address.ToString(),
            Port = endpoint.Port,
            Database = "synthetic",
            Username = "readiness-check",
            Timeout = 2
        };
        await using var dataSource = NpgsqlDataSource.Create(settings.ConnectionString);

        var result = await new PostgresReadiness(dataSource).CheckHealthAsync(new HealthCheckContext());

        Assert.Equal(HealthStatus.Unhealthy, result.Status);
        Assert.Equal("PostgreSQL indisponível.", result.Description);
        Assert.Null(result.Exception);
    }
}
