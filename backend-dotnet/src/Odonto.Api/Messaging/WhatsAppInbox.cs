using System.Text.Json;
using Dapper;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;
using Odonto.Api.Clinics;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Messaging;

internal static class WhatsAppInbox
{
    private const int MaxBodyLength = 1600;

    internal static void Map(RouteGroupBuilder api)
    {
        api.MapGet("/clinic/whatsapp/inbox", List);
        api.MapPut("/clinic/whatsapp/inbox/{id:guid}/resolve", Resolve).Produces(StatusCodes.Status204NoContent);
    }

    internal static Task Enqueue(
        NpgsqlConnection db, NpgsqlTransaction tx, Guid clinic, string sid,
        string kind, string phone, string body, IDataProtectionProvider keys, DateTimeOffset now)
    {
        var message = new InboxMessage(phone, BoundedBody(body));
        var payload = Protector(keys, clinic).Protect(JsonSerializer.Serialize(message));
        return db.ExecuteAsync("""
            INSERT INTO odonto.whatsapp_inbox (id,clinic_id,message_sid,kind,protected_message,received_at,expires_at)
            VALUES (@id,@clinic,@sid,@kind,@payload,@now,@expires) ON CONFLICT (clinic_id,message_sid) DO NOTHING
            """, new { id = Guid.NewGuid(), clinic, sid, kind, payload, now, expires = now.AddDays(7) }, tx);
    }

    private static Task<WhatsAppInboxItem[]> List(
        int? offset, HttpContext http, ClinicData data, IDataProtectionProvider keys, TimeProvider clock) =>
        data.Read(http, async (db, actor, clinic) =>
        {
            actor.RequireRole("admin", "reception");
            var rows = await db.QueryAsync<InboxRow>("""
                SELECT id,kind,received_at AS "ReceivedAt",protected_message AS "ProtectedMessage"
                FROM odonto.whatsapp_inbox
                WHERE clinic_id=@clinic AND resolved_at IS NULL AND expires_at>@now
                ORDER BY received_at,id LIMIT 50 OFFSET @skip
                """, new { clinic, now = clock.GetUtcNow(), skip = Math.Max(0, offset ?? 0) });
            var protector = Protector(keys, clinic);
            return rows.Select(row =>
            {
                var message = JsonSerializer.Deserialize<InboxMessage>(protector.Unprotect(row.ProtectedMessage))!;
                return new WhatsAppInboxItem(row.Id, row.Kind, message.Phone, message.Body, row.ReceivedAt);
            }).ToArray();
        });

    private static Task<IResult> Resolve(Guid id, HttpContext http, ClinicData data, TimeProvider clock) =>
        data.Write<IResult>(http, ["admin", "reception"], async (db, tx, actor, clinic, _) =>
        {
            var now = clock.GetUtcNow();
            var changed = await db.ExecuteAsync("""
                UPDATE odonto.whatsapp_inbox SET resolved_at=@now
                WHERE id=@id AND clinic_id=@clinic AND resolved_at IS NULL AND expires_at>@now
                """, new { id, clinic, now }, tx);
            if (changed == 1)
            {
                await Audit.AddAsync(db, tx, actor, "whatsapp.inbox.resolved", id);
                return TypedResults.NoContent();
            }

            var exists = await db.QuerySingleAsync<bool>("""
                SELECT EXISTS (
                    SELECT 1 FROM odonto.whatsapp_inbox
                    WHERE id=@id AND clinic_id=@clinic AND expires_at>@now AND resolved_at IS NOT NULL
                )
                """, new { id, clinic, now }, tx);
            return exists ? TypedResults.NoContent() : throw ApiException.NotFound();
        });

    private static IDataProtector Protector(IDataProtectionProvider keys, Guid clinic) =>
        keys.CreateProtector("odonto.whatsapp-inbox.v1").CreateProtector(clinic.ToString("D"));

    internal static string? BoundedBody(string body)
    {
        if (string.IsNullOrWhiteSpace(body))
        {
            return null;
        }

        if (body.Length <= MaxBodyLength)
        {
            return body;
        }

        var count = char.IsHighSurrogate(body[MaxBodyLength - 1]) ? MaxBodyLength - 1 : MaxBodyLength;
        return body[..count];
    }

    private sealed record InboxRow(Guid Id, string Kind, DateTime ReceivedAt, string ProtectedMessage);
    private sealed record InboxMessage(string Phone, string? Body);
}

internal sealed record WhatsAppInboxItem(Guid Id, string Kind, string Phone, string? Body, DateTime ReceivedAt);
