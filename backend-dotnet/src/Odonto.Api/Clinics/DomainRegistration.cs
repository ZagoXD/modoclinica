using System.Text.RegularExpressions;
using Dapper;
using Odonto.Api.Billing;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Clinics;

internal static class DomainRegistration
{
    private const string Order = """
        SELECT hostname,registration_usd AS "RegistrationUsd",renewal_usd AS "RenewalUsd",state
        FROM odonto.registrar_orders WHERE clinic_id=@clinic
        """;

    internal static void Map(RouteGroupBuilder api)
    {
        var routes = api.MapGroup("/clinic/site/registrar");
        routes.MapGet("/quote", Quote).Produces<RegistrarOption[]>().RequireRateLimiting("identity");
        routes.MapGet("/order", Read).Produces<RegistrarOrder>().Produces(204);
        routes.MapPost("/order", Buy).Produces<RegistrarOrder>().RequireRateLimiting("identity");
        routes.MapPost("/order/refresh", Refresh).Produces<RegistrarOrder>().RequireRateLimiting("identity");
    }

    private static Task<RegistrarOption[]> Quote(string? hostname, HttpContext http, ClinicData data, DomainCloudflare cloudflare) =>
        data.Read(http, (_, actor, _) =>
        {
            actor.RequireRole("admin");
            return cloudflare.Quote(Hostname(hostname), http.RequestAborted);
        });

    private static Task<IResult> Read(HttpContext http, ClinicData data) =>
        data.Read<IResult>(http, async (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            var order = await db.QuerySingleOrDefaultAsync<RegistrarOrder>(Order, new { clinic });
            return order is null ? Results.NoContent() : Results.Ok(order);
        });

    private static async Task<RegistrarOrder> Buy(RegistrarPurchase input, HttpContext http, ClinicData data,
        DomainCloudflare cloudflare, TimeProvider clock)
    {
        var booking = await data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            await BillingEndpoints.RequirePaidAction(db, tx, clinic);
            var now = clock.GetUtcNow();
            var subscription = await BillingEndpoints.Get(db, clinic, tx);
            if (!BillingEndpoints.HasPaidSite(subscription, now))
            {
                throw ApiException.Conflict("billing_upgrade_required", "Contrate o adicional Site antes de comprar um domínio.");
            }
            var hostname = Hostname(input.Hostname);
            var current = await db.QuerySingleOrDefaultAsync<RegistrarOrder>(Order, new { clinic }, tx);
            if (current is not null && current.State != "failed")
            {
                if (current.Hostname != hostname)
                {
                    throw ApiException.Conflict("registrar_order_exists", "Sua clínica já tem um registro de domínio.");
                }
                return new Reservation(current, null);
            }
            if (!cloudflare.Enabled || !cloudflare.RegistrarEnabled || cloudflare.RegistrarBudget <= 0)
            {
                throw ApiException.Conflict("registrar_purchase_unavailable", "A compra no registrador ainda não está habilitada neste ambiente.");
            }
            await DomainExits.RequireNoPending(db, tx, clinic);
            if (await db.QuerySingleAsync<bool>("""
                SELECT EXISTS(SELECT 1 FROM odonto.clinic_sites WHERE clinic_id=@clinic AND hostname IS NOT NULL)
                    OR EXISTS(SELECT 1 FROM odonto.managed_site_hosts WHERE hostname=@hostname)
                """, new { clinic, hostname }, tx))
            {
                throw ApiException.Conflict("registrar_binding_conflict", "Libere o vínculo atual para registrar um novo domínio.");
            }
            var contact = Contact(input.Contact);
            var option = (await cloudflare.Check([hostname], http.RequestAborted)).SingleOrDefault();
            var price = ConfirmPrice(option, input.RegistrationUsd, input.RenewalUsd, cloudflare.RegistrarBudget);
            var order = new RegistrarOrder(hostname, price.RegistrationCost, price.RenewalCost, "pending");
            await db.ExecuteAsync("""
                INSERT INTO odonto.registrar_orders (clinic_id,hostname,registration_usd,renewal_usd,state,created_at)
                VALUES (@clinic,@hostname,@RegistrationUsd,@RenewalUsd,'pending',@now)
                ON CONFLICT (clinic_id) DO UPDATE SET hostname=excluded.hostname,registration_usd=excluded.registration_usd,
                    renewal_usd=excluded.renewal_usd,state='pending',created_at=excluded.created_at
                """, new { clinic, hostname, order.RegistrationUsd, order.RenewalUsd, now }, tx);
            await db.ExecuteAsync("""
                INSERT INTO odonto.domain_onboarding (clinic_id,hostname,mode,token,expires_at)
                VALUES (@clinic,@hostname,'register',@token,@expires)
                ON CONFLICT (clinic_id) DO UPDATE SET hostname=excluded.hostname, mode='register',zone=NULL,
                    token=excluded.token,expires_at=excluded.expires_at,nameservers=NULL,ownership_at=NULL,delegated_at=NULL
                """, new
            {
                clinic,
                hostname,
                token = "modo-clinica-" + Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(24)),
                expires = now.AddDays(7)
            }, tx);
            await Audit.AddAsync(db, tx, actor, "site.registrar.requested", clinic);
            return new Reservation(order, contact);
        });
        if (booking.Contact is null)
        {
            return booking.Order;
        }

        // The committed order is the fence. An uncertain POST is reconciled through status, never reissued automatically.
        try
        {
            var result = await cloudflare.Register(booking.Order.Hostname, booking.Contact, http.RequestAborted);
            return await SaveProviderStatus(booking.Order.Hostname, result, http, data);
        }
        catch (ApiException error) when (error.Status == 503)
        {
            return booking.Order;
        }
        catch (ApiException error) when (error.Code == "registrar_contact_rejected")
        {
            await SaveProviderStatus(booking.Order.Hostname, new RegistrarStatus("failed"), http, data);
            throw;
        }
    }

    private static Task<RegistrarOrder> SaveProviderStatus(string hostname, RegistrarStatus result, HttpContext http, ClinicData data) =>
        data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            var order = await db.QuerySingleAsync<RegistrarOrder>(Order, new { clinic }, tx);
            var state = result.State switch
            {
                "succeeded" => "registered",
                "failed" => "failed",
                "action_required" => "action_required",
                _ => "pending"
            };
            if (order.Hostname == hostname && (order.State is "pending" or "action_required") && order.State != state)
            {
                await db.ExecuteAsync("UPDATE odonto.registrar_orders SET state=@state WHERE clinic_id=@clinic", new { clinic, state }, tx);
                await Audit.AddAsync(db, tx, actor, "site.registrar." + state, clinic);
                return order with { State = state };
            }
            return order;
        });

    private static async Task<RegistrarOrder> Refresh(HttpContext http, ClinicData data, DomainCloudflare cloudflare,
        DomainAutomation automation, TimeProvider clock)
    {
        var current = await data.Read(http, async (db, actor, clinic) =>
        {
            actor.RequireRole("admin");
            return await db.QuerySingleOrDefaultAsync<RegistrarOrder>(Order, new { clinic }) ?? throw ApiException.NotFound();
        });
        if (current.State is "pending" or "action_required")
        {
            current = await SaveProviderStatus(current.Hostname,
                await cloudflare.RegistrationStatus(current.Hostname, http.RequestAborted), http, data);
        }
        if (current.State != "registered")
        {
            return current;
        }
        return await data.Write(http, ["admin"], async (db, tx, actor, clinic, _) =>
        {
            await BillingEndpoints.RequirePaidAction(db, tx, clinic);
            var order = await db.QuerySingleAsync<RegistrarOrder>(Order, new { clinic }, tx);
            if (order.State != "registered")
            {
                return order;
            }
            var zone = await cloudflare.EnsureZone(order.Hostname, http.RequestAborted);
            if (zone.Status != "active")
            {
                return order;
            }
            var result = await automation.Advance(db, tx, actor, clinic, order.Hostname, "connect", zone.Name, true,
                clock.GetUtcNow(), http.RequestAborted);
            if (result?.State != "linked")
            {
                return order;
            }
            await db.ExecuteAsync("UPDATE odonto.registrar_orders SET state='linked' WHERE clinic_id=@clinic", new { clinic }, tx);
            return order with { State = "linked" };
        });
    }

    internal static string Hostname(string? value)
    {
        var hostname = ClinicSites.Hostname(value);
        if (hostname.Equals("modoclinica.com", StringComparison.Ordinal) || hostname.EndsWith(".modoclinica.com", StringComparison.Ordinal))
        {
            throw ApiException.Invalid("invalid_hostname", "Informe um domínio externo ao Modo Clínica.");
        }
        return hostname;
    }

    internal static RegistrarContact Contact(RegistrarContactInput? input)
    {
        if (input is null)
        {
            throw ApiException.Invalid("missing_registrar_contact", "Informe os dados do titular do domínio.");
        }
        var phone = Input.Required(input.Phone, "telefone do titular", 22);
        if (!Regex.IsMatch(phone, @"^\+55\.[1-9][0-9]{9,10}$"))
        {
            throw ApiException.Invalid("invalid_registrar_phone", "Use o formato +55.DDDNUMERO para o telefone do titular.");
        }
        return new(Input.Required(input.Name, "nome do titular", 150), Input.Optional(input.Organization, "organização", 150),
            Input.Email(input.Email), phone, Input.Required(input.Street, "endereço do titular", 180),
            Input.Required(input.City, "cidade do titular", 90), Input.Required(input.State, "UF do titular", 2).ToUpperInvariant(),
            Input.Required(input.PostalCode, "CEP do titular", 9));
    }

    internal static RegistrarPrice ConfirmPrice(RegistrarOption? option, decimal registration, decimal renewal, decimal limit)
    {
        if (option is not { Registrable: true, Pricing: { Currency: "USD" } price })
        {
            throw ApiException.Conflict("registrar_domain_unavailable", "O domínio deixou de estar disponível para compra.");
        }
        if (price.RegistrationCost != registration || price.RenewalCost != renewal || price.RegistrationCost > limit ||
            !SupportedMoney(price.RegistrationCost) || !SupportedMoney(price.RenewalCost))
        {
            throw ApiException.Conflict("registrar_price_changed", "Consulte novamente o preço e confirme a cotação atual.");
        }
        return price;
    }

    private static bool SupportedMoney(decimal value) => value is > 0 and < 100000000 && decimal.Round(value, 2) == value;

    private sealed record Reservation(RegistrarOrder Order, RegistrarContact? Contact);
}

internal sealed record RegistrarOrder(string Hostname, decimal RegistrationUsd, decimal RenewalUsd, string State);
internal sealed record RegistrarPurchase(string? Hostname, decimal RegistrationUsd, decimal RenewalUsd, RegistrarContactInput? Contact);
internal sealed record RegistrarContactInput(string? Name, string? Organization, string? Email, string? Phone, string? Street,
    string? City, string? State, string? PostalCode);
