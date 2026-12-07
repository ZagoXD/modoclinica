"""Live HTTP and PostgreSQL, with Mercado Pago confined to the local fixture."""

from datetime import UTC, datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor
import hashlib
import hmac
import json
import os
from time import monotonic, sleep, time
from unittest import TestCase, main
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from uuid import uuid4

from contract_clinic import ClinicFixture
from contract_billing_notices import await_notice, notices
from contract_identity import mailbox
from http_support import BASE, Client
from stack_sql import postgres


def fixture(resources):
    request = Request(
        os.environ["MODO_TEST_PROVIDER_URL"] + "/fixtures",
        json.dumps(resources).encode(),
        {"Content-Type": "application/json"},
    )
    with urlopen(request, timeout=5) as response:
        return response.status


def fixture_read_count(path):
    url = (
        os.environ["MODO_TEST_PROVIDER_URL"]
        + "/fixtures/read-count?"
        + urlencode({"path": path})
    )
    with urlopen(url, timeout=5) as response:
        return json.load(response)


def fixture_write_count(path):
    url = (
        os.environ["MODO_TEST_PROVIDER_URL"]
        + "/fixtures/write-count?"
        + urlencode({"path": path})
    )
    with urlopen(url, timeout=5) as response:
        return json.load(response)


def await_fixture_read(path, previous):
    deadline = monotonic() + 10
    while fixture_read_count(path) <= previous:
        if monotonic() >= deadline:
            raise AssertionError(f"The worker did not read the local fixture at {path}")
        sleep(0.1)


def notify(
    identifier, *, secret="fixture-mp-webhook", topic="subscription_authorized_payment"
):
    stamp = int(time())
    request_id = str(uuid4())
    manifest = f"id:{identifier};request-id:{request_id};ts:{stamp};"
    digest = hmac.new(secret.encode(), manifest.encode(), hashlib.sha256).hexdigest()
    request = Request(
        f"{BASE}/webhooks/mercadopago?data.id={identifier}&type={topic}",
        b"{}",
        {
            "Content-Type": "application/json",
            "x-request-id": request_id,
            "x-signature": f"ts={stamp},v1={digest}",
        },
    )
    try:
        with urlopen(request, timeout=5) as response:
            return response.status
    except HTTPError as error:
        with error:
            return error.code


def await_query(query, expected, *, timeout=14):
    deadline = monotonic() + timeout
    while True:
        found = postgres(query)
        if found == expected or monotonic() >= deadline:
            return found
        sleep(0.2)


def invoice_for(provider_id, payment_id, debit=None):
    return {
        "preapproval_id": provider_id,
        "payment": {"id": payment_id},
        "debit_date": (debit or datetime.now(UTC)).isoformat(),
    }


class MercadoPagoContract(TestCase):
    def test_coupon_requires_explicit_checkout_and_converts_only_after_payment(self):
        clinic = ClinicFixture()
        demo = "10000000-0000-4000-8000-000000000002"
        operator, _, _ = clinic.actor_client("operator")
        admin, _, _ = clinic.actor_client("admin", clinic_id=demo)
        checkout = "/clinic/billing/checkout"
        identifier = uuid4()
        purchase = {
            "id": str(identifier),
            "plan": "clinic",
            "offerVersion": 2,
            "addons": ["site"],
            "payerEmail": "test_payer@testuser.com",
            "cardToken": "fixture_token_approved",
        }
        try:
            self.assertEqual(
                operator.request(
                    f"/operations/clinics/{demo}/demonstration",
                    "PUT",
                    {
                        "plan": "clinic",
                        "reason": "Checkout sintético",
                        "couponCode": "CORTESIA30",
                    },
                )[0],
                200,
            )
            self.assertTrue(
                admin.request("/clinic/subscription")[1]["checkoutAvailable"]
            )
            self.assertEqual(
                admin.request(checkout, "POST", purchase)[1]["code"],
                "demonstration_billing_disabled",
            )
            self.assertEqual(
                admin.request(
                    "/clinic/billing/plan-upgrade",
                    "POST",
                    {"checkoutId": str(identifier), "offerVersion": 2},
                )[1]["code"],
                "plan_upgrade_requires_checkout",
            )
            status, current = admin.request(
                checkout, "POST", dict(purchase, convertCoupon=True)
            )
            self.assertEqual((status, current["state"]), (200, "pending"))
            self.assertEqual(
                admin.request("/clinic/subscription")[1]["state"]["accessCoupon"],
                "CORTESIA30",
            )
            self.assertEqual(
                fixture(
                    {
                        "/authorized_payments/96721": invoice_for(
                            identifier.hex, 96722
                        ),
                        "/v1/payments/96722": {
                            "status": "approved",
                            "live_mode": False,
                            "collector_id": 7,
                            "currency_id": "BRL",
                            "transaction_amount": current["amountCents"] / 100,
                            "date_approved": datetime.now(UTC).isoformat(),
                        },
                    }
                ),
                200,
            )
            self.assertEqual(notify("96721"), 204)
            self.assertEqual(
                await_query(
                    f"SELECT is_demonstration FROM odonto.subscriptions WHERE clinic_id='{demo}';",
                    "f",
                ),
                "f",
            )
            self.assertEqual(
                admin.request("/clinic/subscription")[1]["state"]["code"], "active"
            )
            self.assertEqual(
                postgres(
                    f"SELECT revoked_at IS NOT NULL FROM odonto.demonstration_grants WHERE clinic_id='{demo}';"
                ),
                "t",
            )
        finally:
            postgres(f"""
                DELETE FROM odonto.checkout_test_payments WHERE checkout_id='{identifier}';
                DELETE FROM odonto.checkout_attempts WHERE id='{identifier}';
                DELETE FROM odonto.demonstration_grants WHERE clinic_id='{demo}';
                UPDATE odonto.subscriptions SET is_demonstration=false,test_paid_until=NULL,test_site_paid_until=NULL WHERE clinic_id='{demo}';
                """)

    def test_regulatory_proof_is_order_scoped_and_sent_to_twilio(self):
        demo = "10000000-0000-4000-8000-000000000002"
        clinic = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        admin, _, _ = clinic.actor_client("admin", clinic_id=demo)
        reception, _, _ = clinic.actor_client("reception", clinic_id=demo)
        status, order = admin.request(
            "/clinic/whatsapp/line-orders", "POST", {"areaCode": "16"}
        )
        self.assertEqual(status, 200, order)
        identifier = order["id"]
        path = f"/clinic/whatsapp/line-orders/{identifier}/regulatory"
        sid = "BU" + "2" * 32
        provider_path = "/v2/RegulatoryCompliance/Bundles/" + sid
        try:
            self.assertEqual(clinic.client.request(path)[0], 404)
            self.assertEqual(reception.request(path)[0], 403)
            self.assertEqual(
                admin.request(path),
                (
                    200,
                    {
                        "enabled": True,
                        "state": "awaiting_documents",
                        "validUntil": None,
                    },
                ),
            )
            self.assertEqual(len(admin.request(path + "/requirements")[1]), 2)
            self.assertEqual(admin.request(path, "POST", {})[0], 415)
            operation = f"/operations/clinics/{demo}/whatsapp/line-orders/{identifier}"
            terms = {"number": "+551633334444", "monthlyCents": 4900, "setupCents": 500}
            self.assertEqual(
                operator.request(
                    operation + "/commercial-quote",
                    "POST",
                    dict(terms, number="+551133334444"),
                )[0],
                400,
            )
            status, offer = operator.request(
                operation + "/commercial-quote", "POST", terms
            )
            self.assertEqual(status, 200, offer)
            self.assertEqual(offer["quotedNumber"], terms["number"])
            purchase = {
                "offerVersion": offer["offerVersion"],
                "maximumMonthlyCents": 4900,
                "maximumSetupCents": 500,
            }
            self.assertEqual(
                admin.request(
                    f"/clinic/whatsapp/line-orders/{identifier}/accept",
                    "POST",
                    {"offerVersion": offer["offerVersion"]},
                )[0],
                200,
            )
            self.assertEqual(
                operator.request(
                    operation + "/purchase", "POST", dict(purchase, maximumSetupCents=0)
                )[1]["code"],
                "line_purchase_not_authorized",
            )
            self.assertEqual(
                operator.request(operation + "/purchase", "POST", purchase)[1]["code"],
                "line_regulatory_approval_required",
            )

            def upload(
                content,
                consent="1",
                document_type="utility_bill",
                second="document1",
                media_type="application/pdf",
            ):
                boundary = "modo-synthetic-boundary"
                values = {
                    "legalName": "Clínica sintética",
                    "email": "clinica@example.test",
                    "taxId": "11222333000181",
                    "street": "Rua sintética, 10",
                    "city": "Ribeirão Preto",
                    "state": "SP",
                    "postal": "14000000",
                    "consent": consent,
                    "type0": "business_registration",
                    "type1": document_type,
                }
                data = b"".join(
                    f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode()
                    for key, value in values.items()
                )
                for key in ("document0", second):
                    data += (
                        (
                            f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"; filename="nome-original.pdf"\r\n'
                            f"Content-Type: {media_type}\r\n\r\n"
                        ).encode()
                        + content
                        + b"\r\n"
                    )
                data += f"--{boundary}--\r\n".encode()
                request = Request(
                    BASE + path,
                    data,
                    {
                        "Content-Type": "multipart/form-data; boundary=" + boundary,
                        "X-Odonto-Request": "1",
                        "Cookie": f"odonto_session={admin.session_token}",
                    },
                )
                try:
                    with urlopen(request, timeout=8) as response:
                        return response.status, json.load(response)
                except HTTPError as error:
                    with error:
                        return error.code, json.load(error)

            self.assertEqual(upload(b"%PDF-1.4 proof", "0")[0], 400)
            self.assertEqual(upload(b"fake image data")[0], 400)
            self.assertEqual(
                upload(b"%PDF-1.4 proof", document_type="wrong_type")[0], 400
            )
            self.assertEqual(upload(b"%PDF-1.4 proof", second="wrong_file")[0], 400)
            self.assertEqual(upload(b"%PDF-" + b"a" * (1024 * 1024))[0], 400)
            self.assertEqual(
                admin.request(path + "/refresh", "POST")[1]["state"],
                "awaiting_documents",
            )
            self.assertEqual(fixture({"regulatory_evaluation": "noncompliant"}), 200)
            self.assertEqual(upload(b"%PDF-1.4 proof")[1]["state"], "rejected")
            self.assertEqual(
                admin.request(path + "/refresh", "POST")[1]["state"], "rejected"
            )
            self.assertEqual(
                fixture(
                    {
                        "regulatory_evaluation": "compliant",
                        "regulatory_upload_error": True,
                        provider_path: {"status": "twilio-rejected"},
                    }
                ),
                200,
            )
            self.assertEqual(upload(b"%PDF-1.4 proof")[1]["state"], "review")
            self.assertEqual(
                admin.request(path + "/refresh", "POST")[1]["state"], "rejected"
            )
            self.assertEqual(fixture({"regulatory_upload_error": False}), 200)
            self.assertEqual(upload(b"%PDF-1.4 proof")[1]["state"], "checking")
            before = fixture_write_count("/v2/RegulatoryCompliance/SupportingDocuments")
            self.assertEqual(upload(b"%PDF-1.4 proof")[1]["state"], "checking")
            self.assertEqual(
                fixture_write_count("/v2/RegulatoryCompliance/SupportingDocuments"),
                before,
            )
            self.assertEqual(
                fixture(
                    {
                        provider_path: {
                            "status": "twilio-approved",
                            "valid_until": "2020-12-02T14:00:00Z",
                        }
                    }
                ),
                200,
            )
            self.assertEqual(
                operator.request(operation + "/purchase", "POST", purchase)[1]["code"],
                "line_regulatory_approval_required",
            )
            self.assertEqual(
                fixture(
                    {
                        provider_path: {
                            "status": "twilio-approved",
                            "valid_until": "2027-12-02T14:00:00Z",
                        }
                    }
                ),
                200,
            )
            self.assertEqual(
                admin.request(path + "/refresh", "POST")[1]["state"], "approved"
            )
            status, provisioned = operator.request(
                operation + "/purchase", "POST", purchase
            )
            self.assertEqual((status, provisioned["state"]), (200, "provisioned"))
            self.assertEqual(
                operator.request(operation + "/purchase", "POST", purchase),
                (200, provisioned),
            )
            postgres(
                f"UPDATE odonto.phone_line_orders SET state='purchase_review' WHERE id='{identifier}';"
            )
            self.assertEqual(
                operator.request(operation + "/purchase", "POST", purchase),
                (200, provisioned),
            )
            postgres(
                f"UPDATE odonto.phone_line_orders SET state='purchase_review' WHERE id='{identifier}';"
            )
            self.assertEqual(fixture({"line:" + terms["number"]: []}), 200)
            self.assertEqual(
                operator.request(operation + "/purchase", "POST", purchase)[1]["state"],
                "purchase_review",
            )
            self.assertEqual(
                fixture_write_count(
                    "/2010-04-01/Accounts/AC" + "1" * 32 + "/IncomingPhoneNumbers.json"
                ),
                1,
            )
            self.assertEqual(
                postgres(
                    f"SELECT bundle_sid FROM odonto.line_regulatory_submissions WHERE order_id='{identifier}';"
                ),
                sid,
            )
        finally:
            postgres(f"""
                DELETE FROM odonto.line_regulatory_submissions WHERE order_id='{identifier}';
                DELETE FROM odonto.phone_line_orders WHERE id='{identifier}';
                """)

    def test_self_service_twilio_uses_live_quote_and_reconciles_the_same_number(self):
        demo = "10000000-0000-4000-8000-000000000002"
        clinic = ClinicFixture()
        admin, _, _ = clinic.actor_client("admin", clinic_id=demo)
        reception, _, _ = clinic.actor_client("reception", clinic_id=demo)
        route = "/clinic/whatsapp/line-orders"
        self.assertEqual(
            reception.request(route + "/quote", "POST", {"areaCode": "16"})[0], 403
        )
        self.assertEqual(
            admin.request(route + "/quote", "POST", {"areaCode": "00"})[0], 400
        )
        status, order = admin.request(route, "POST", {"areaCode": "16"})
        self.assertEqual(status, 200, order)
        identifier = order["id"]
        purchase = f"{route}/{identifier}/purchase"
        regulatory = f"{route}/{identifier}/regulatory"
        bundle = "BU" + "2" * 32
        address = "AD" + "4" * 32
        provider = "/2010-04-01/Accounts/AC" + "1" * 32 + "/IncomingPhoneNumbers.json"
        try:
            status, quote = admin.request(route + "/quote", "POST", {"areaCode": "16"})
            self.assertEqual(
                (status, quote["id"], quote["providerMonthlyUsd"]), (200, identifier, 4)
            )
            self.assertEqual(quote["quotedNumber"], "+551623980421")
            terms = {"offerVersion": quote["offerVersion"]}
            self.assertEqual(clinic.client.request(purchase, "POST", terms)[0], 404)
            self.assertEqual(
                admin.request(purchase, "POST", {"offerVersion": 0})[1]["code"],
                "line_purchase_not_authorized",
            )
            self.assertEqual(
                admin.request(purchase, "POST", terms)[1]["code"],
                "line_regulatory_approval_required",
            )
            postgres(f"""
                INSERT INTO odonto.line_regulatory_submissions (order_id,clinic_id,state,bundle_sid,address_sid,submitted_at,updated_at,valid_until)
                VALUES ('{identifier}','{demo}','approved','{bundle}','{address}',now(),now(),now()+interval '1 day');
                """)
            fixture(
                {
                    "/v2/RegulatoryCompliance/Bundles/" + bundle: {
                        "status": "twilio-approved",
                        "valid_until": "2027-12-02T14:00:00Z",
                    }
                }
            )
            self.assertEqual(admin.request(regulatory)[1]["state"], "approved")
            postgres(
                f"UPDATE odonto.subscriptions SET is_demonstration=true WHERE clinic_id='{demo}';"
            )
            try:
                self.assertEqual(
                    admin.request(purchase, "POST", terms)[1]["code"],
                    "billing_upgrade_required",
                )
            finally:
                postgres(
                    f"UPDATE odonto.subscriptions SET is_demonstration=false WHERE clinic_id='{demo}';"
                )
            self.assertEqual(
                admin.request(f"{route}/{identifier}/accept", "POST", terms)[1]["code"],
                "line_state_conflict",
            )
            before = fixture_write_count(provider)
            status, purchased = admin.request(purchase, "POST", terms)
            self.assertEqual(
                (status, purchased["state"]), (200, "provisioned"), purchased
            )
            self.assertEqual(admin.request(purchase, "POST", terms), (200, purchased))
            self.assertEqual(fixture_write_count(provider), before + 1)
        finally:
            postgres(f"""
                DELETE FROM odonto.line_regulatory_submissions WHERE order_id='{identifier}';
                DELETE FROM odonto.phone_line_orders WHERE id='{identifier}';
                """)

    def test_self_service_registrar_quotes_and_reconciles_until_https(self):
        clinic = ClinicFixture()
        route = "/clinic/site/registrar"
        account = "/client/v4/accounts/" + "a" * 32 + "/registrar"
        registrar = account + "/registrations"
        unavailable = "ocupado.example"
        hostname = "disponivel.example"
        zone_path = "/client/v4/zones?name=" + hostname + "&account.id=" + "a" * 32
        edge_path = (
            "/client/v4/zones/" + "b" * 32 + "/custom_hostnames?hostname=" + hostname
        )
        status_path = registrar + f"/{hostname}/registration-status"
        search = account + "/domain-search?limit=5&q=ocupado"
        available = {
            "name": hostname,
            "registrable": True,
            "pricing": {
                "currency": "USD",
                "registration_cost": "9.90",
                "renewal_cost": "11.00",
            },
        }
        fixture(
            {
                search: {"domains": [{"name": hostname}]},
                "registrar:" + hostname: available,
            }
        )
        self.assertEqual(clinic.client.request(route + "/order"), (204, None))
        self.assertEqual(
            Client().request(route + "/quote?hostname=" + unavailable)[0], 401
        )
        reply, options = clinic.client.request(route + "/quote?hostname=" + unavailable)
        self.assertEqual(reply, 200, options)
        self.assertEqual(
            [(item["name"], item["registrable"]) for item in options],
            [(unavailable, False), (hostname, True)],
        )
        terms = {
            "hostname": hostname,
            "registrationUsd": 9.90,
            "renewalUsd": 11,
            "contact": {
                "name": "Pessoa de teste",
                "email": "qa@example.test",
                "phone": "+55.16900000000",
                "street": "Rua de teste, 1",
                "city": "Ribeirão Preto",
                "state": "SP",
                "postalCode": "14000000",
            },
        }
        before = fixture_write_count(registrar)
        self.assertEqual(
            clinic.client.request(route + "/order", "POST", terms)[1]["code"],
            "billing_upgrade_required",
        )
        postgres(
            f"UPDATE odonto.subscriptions SET test_site_paid_until=current_date+30 WHERE clinic_id='{clinic.clinic}';"
        )
        self.assertEqual(
            clinic.client.request(
                route + "/order", "POST", dict(terms, registrationUsd=8)
            )[1]["code"],
            "registrar_price_changed",
        )
        self.assertEqual(
            clinic.client.request(
                route + "/order", "POST", dict(terms, hostname=unavailable)
            )[1]["code"],
            "registrar_domain_unavailable",
        )
        self.assertEqual(fixture_write_count(registrar), before)
        fixture(
            {"registrar:timeout:" + hostname: True, status_path: {"state": "pending"}}
        )
        self.assertEqual(
            clinic.client.request(route + "/order", "POST", terms)[1]["state"],
            "pending",
        )
        self.assertEqual(
            clinic.client.request(route + "/order", "POST", terms)[1]["state"],
            "pending",
        )
        self.assertEqual(
            clinic.client.request(
                route + "/order", "POST", dict(terms, hostname=unavailable)
            )[1]["code"],
            "registrar_order_exists",
        )
        self.assertEqual(
            clinic.client.request("/clinic/site/domain-request", "DELETE")[1]["code"],
            "registration_in_progress",
        )
        self.assertEqual(fixture_write_count(registrar), before + 1)
        self.assertEqual(
            clinic.client.request(route + "/order/refresh", "POST")[1]["state"],
            "pending",
        )
        fixture({status_path: {"state": "action_required"}})
        self.assertEqual(
            clinic.client.request(route + "/order/refresh", "POST")[1]["state"],
            "action_required",
        )
        fixture(
            {
                status_path: {"state": "succeeded"},
                zone_path: [
                    {
                        "id": "c" * 32,
                        "name": hostname,
                        "status": "pending",
                        "name_servers": ["a.example", "b.example"],
                    }
                ],
            }
        )
        self.assertEqual(
            clinic.client.request(route + "/order/refresh", "POST")[1]["state"],
            "registered",
        )
        fixture(
            {
                zone_path: [
                    {
                        "id": "c" * 32,
                        "name": hostname,
                        "status": "active",
                        "name_servers": ["a.example", "b.example"],
                    }
                ]
            }
        )
        self.assertEqual(
            clinic.client.request(route + "/order/refresh", "POST")[1]["state"],
            "registered",
        )
        fixture(
            {
                edge_path: [
                    {
                        "id": hashlib.sha256(hostname.encode()).hexdigest()[:32],
                        "hostname": hostname,
                        "status": "active",
                        "custom_origin_server": "sites-dev.modoclinica.com",
                        "ssl": {"status": "active"},
                    }
                ]
            }
        )
        self.assertEqual(
            clinic.client.request(route + "/order/refresh", "POST")[1]["state"],
            "linked",
        )
        self.assertEqual(
            postgres(
                f"SELECT hostname FROM odonto.clinic_sites WHERE clinic_id='{clinic.clinic}';"
            ),
            hostname,
        )
        self.assertEqual(
            clinic.client.request(route + "/order/refresh", "POST")[1]["state"],
            "linked",
        )
        other = ClinicFixture()
        self.assertEqual(other.client.request(route + "/order"), (204, None))
        self.assertEqual(other.client.request(route + "/order/refresh", "POST")[0], 404)
        postgres(
            f"UPDATE odonto.subscriptions SET test_site_paid_until=current_date+30 WHERE clinic_id='{other.clinic}';"
        )
        self.assertEqual(
            other.client.request(route + "/order", "POST", terms)[1]["code"],
            "registrar_binding_conflict",
        )

    def test_self_service_registrar_allows_new_attempt_after_definitive_rejection(self):
        clinic = ClinicFixture()
        route = "/clinic/site/registrar/order"
        registrar = "/client/v4/accounts/" + "a" * 32 + "/registrar/registrations"
        hostname = "registro-rejeitado.example"
        status_path = registrar + f"/{hostname}/registration-status"
        pricing = {
            "currency": "USD",
            "registration_cost": "10.00",
            "renewal_cost": "11.00",
        }
        available = {"name": hostname, "registrable": True, "pricing": pricing}
        fixture({"registrar:" + hostname: available})
        postgres(
            f"UPDATE odonto.subscriptions SET test_site_paid_until=current_date+30 WHERE clinic_id='{clinic.clinic}';"
        )
        body = {
            "hostname": hostname,
            "registrationUsd": 10,
            "renewalUsd": 11,
            "contact": {
                "name": "Pessoa Teste",
                "email": "qa@example.test",
                "phone": "+55.16900000000",
                "street": "Rua de teste, 2",
                "city": "Ribeirão Preto",
                "state": "SP",
                "postalCode": "14000000",
            },
        }
        before = fixture_write_count(registrar)
        self.assertEqual(
            clinic.client.request(route, "POST", dict(body, renewalUsd=12))[1]["code"],
            "registrar_price_changed",
        )
        fixture(
            {
                "registrar:" + hostname: {
                    **available,
                    "pricing": {**pricing, "registration_cost": "26.00"},
                }
            }
        )
        self.assertEqual(
            clinic.client.request(route, "POST", dict(body, registrationUsd=26))[1][
                "code"
            ],
            "registrar_price_changed",
        )
        fixture(
            {"registrar:" + hostname: available, "registrar:reject:" + hostname: True}
        )
        self.assertEqual(
            clinic.client.request(route, "POST", body)[1]["code"],
            "registrar_contact_rejected",
        )
        self.assertEqual(clinic.client.request(route)[1]["state"], "failed")
        fixture(
            {"registrar:reject:" + hostname: False, status_path: {"state": "failed"}}
        )
        self.assertEqual(
            clinic.client.request(route, "POST", body)[1]["state"], "pending"
        )
        self.assertEqual(
            clinic.client.request(route + "/refresh", "POST")[1]["state"], "failed"
        )
        self.assertEqual(fixture_write_count(registrar), before + 2)

    def test_panel_upgrade_reprices_the_same_contract_and_applies_confirmed_cycle(self):
        clinic = ClinicFixture()
        other = ClinicFixture()
        identifier = uuid4()
        route = "/clinic/billing/plan-upgrade"
        checkout = "/clinic/billing/checkout"
        input_data = {
            "id": str(identifier),
            "plan": "solo",
            "offerVersion": 2,
            "payerEmail": "test_payer@testuser.com",
            "cardToken": "fixture_token_approved",
        }
        status, response = clinic.client.request(checkout, "POST", input_data)
        self.assertEqual((status, response["state"]), (200, "pending"))
        contract_path = f"/preapproval/{identifier.hex}"
        plan_query = (
            f"SELECT plan FROM odonto.subscriptions WHERE clinic_id='{clinic.clinic}';"
        )
        amount = response["amountCents"]
        payload = {"checkoutId": str(identifier), "offerVersion": 2}
        self.assertEqual(clinic.client.request(route), (204, None))
        self.assertEqual(clinic.client.request(route, "POST", payload)[0], 409)

        def approve(invoice, value, debit, expected="applied"):
            payment = invoice + 1
            self.assertEqual(
                fixture(
                    {
                        f"/authorized_payments/{invoice}": invoice_for(
                            identifier.hex, payment, debit
                        ),
                        f"/v1/payments/{payment}": {
                            "status": "approved",
                            "live_mode": False,
                            "collector_id": 7,
                            "currency_id": "BRL",
                            "transaction_amount": value / 100,
                            "date_approved": datetime.now(UTC).isoformat(),
                        },
                    }
                ),
                200,
            )
            self.assertEqual(notify(str(invoice)), 204)
            self.assertEqual(
                await_query(
                    f"SELECT state FROM odonto.checkout_provider_inbox WHERE resource_id='{invoice}';",
                    expected,
                ),
                expected,
            )

        now = datetime.now(UTC)
        approve(96701, amount, now - timedelta(days=35))
        self.assertEqual(postgres(plan_query), "solo")
        self.assertEqual(other.client.request(route, "POST", payload)[0], 404)
        self.assertEqual(
            clinic.client.request(route, "POST", dict(payload, offerVersion=1))[0], 409
        )
        self.assertEqual(fixture({contract_path: []}), 200)
        self.assertEqual(
            clinic.client.request(route, "POST", payload)[1]["state"], "review"
        )
        self.assertEqual(
            clinic.client.request(
                f"/clinic/billing/checkouts/{identifier}/cancel", "POST"
            )[1]["code"],
            "checkout_upgrade_in_progress",
        )
        postgres(
            f"UPDATE odonto.checkout_plan_upgrades SET state='pending' WHERE checkout_id='{identifier}';"
        )
        self.assertEqual(
            clinic.client.request(
                f"/clinic/billing/checkouts/{identifier}/cancel", "POST"
            )[1]["code"],
            "checkout_upgrade_in_progress",
        )
        self.assertEqual(
            fixture({contract_path: {"id": identifier.hex, "status": "pending"}}), 200
        )
        self.assertEqual(
            clinic.client.request(route, "POST", payload)[1]["state"], "review"
        )
        self.assertEqual(
            clinic.client.request(route, "POST", dict(payload, includeSite=True))[1][
                "code"
            ],
            "offer_changed",
        )
        self.assertEqual(
            fixture(
                {
                    contract_path: {
                        "id": identifier.hex,
                        "external_reference": str(identifier),
                        "collector_id": 7,
                        "status": "authorized",
                        "auto_recurring": {
                            "currency_id": "BRL",
                            "transaction_amount": amount / 100,
                        },
                    },
                }
            ),
            200,
        )
        status, accepted = clinic.client.request(route, "POST", payload)
        self.assertEqual((status, accepted["state"]), (200, "scheduled"))
        self.assertEqual(postgres(plan_query), "solo")
        self.assertEqual(
            clinic.client.request(route, "POST", payload)[1]["state"], "scheduled"
        )
        self.assertEqual(fixture_write_count(contract_path), 1)
        approve(96707, accepted["amountCents"] + 100, now, expected="review")
        approve(
            96705, accepted["amountCents"], now - timedelta(days=35), expected="review"
        )
        approve(96703, accepted["amountCents"], now)
        self.assertEqual(postgres(plan_query), "clinic")
        self.assertEqual(clinic.client.request(route)[1]["state"], "applied")
        self.assertEqual(
            clinic.client.request(route, "POST", payload)[1]["state"], "applied"
        )
        self.assertEqual(
            clinic.client.request(route, "POST", dict(payload, plan="solo"))[1]["code"],
            "plan_upgrade_unavailable",
        )
        status, site_offer = clinic.client.request(
            route, "POST", dict(payload, includeSite=True)
        )
        self.assertEqual((status, site_offer["state"]), (200, "scheduled"))
        self.assertEqual(site_offer["amountCents"], accepted["amountCents"] + 4900)
        self.assertEqual(
            {
                item["amountCents"]
                for item in clinic.client.request("/clinic/billing/history")[1][
                    "entries"
                ]
            },
            {amount, accepted["amountCents"]},
        )
        self.assertEqual(clinic.client.request(checkout)[1]["id"], str(identifier))

    def test_managed_domains_provision_zone_and_wait_for_delegation_and_tls(self):
        demo = "10000000-0000-4000-8000-000000000002"
        fixture_clinic = ClinicFixture()
        operator, operator_id, _ = fixture_clinic.actor_client("operator")
        admin, admin_id, _ = fixture_clinic.actor_client("admin", clinic_id=demo)
        grant = f"/operations/clinics/{demo}/demonstration"
        path = "/clinic/site/domain-request"
        zone = f"auto-{uuid4().hex}.example.test"
        host = f"clinica.{zone}"
        exit_id = str(uuid4())
        servers = ["a.ns.cloudflare.com", "b.ns.cloudflare.com"]
        zones = f"/client/v4/zones?name={zone}&account.id={'a' * 32}"
        custom = f"/client/v4/zones/{'b' * 32}/custom_hostnames"
        self.assertEqual(
            operator.request(
                grant,
                "PUT",
                {
                    "plan": "clinic",
                    "reason": "DNS sintético",
                    "couponCode": "CORTESIA30",
                },
            )[0],
            200,
        )
        try:
            status, claim = admin.request(
                path, "PUT", {"hostname": host, "mode": "migrate", "zone": zone}
            )
            self.assertEqual(status, 200, claim)
            self.assertTrue(claim["automatic"])
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"], "awaiting_txt"
            )
            proof = {
                "name": claim["txtName"] + ".",
                "type": 16,
                "data": json.dumps(claim["txtValue"]),
            }
            self.assertEqual(
                fixture(
                    {"dns:TXT:" + claim["txtName"]: {"Status": 0, "Answer": [proof]}}
                ),
                200,
            )
            status, waiting = admin.request(path + "/verify", "POST")
            self.assertEqual(status, 200, waiting)
            self.assertEqual(waiting["state"], "awaiting_nameservers")
            self.assertEqual(waiting["nameservers"], servers)
            ns = [
                {"name": zone + ".", "type": 2, "data": name + "."} for name in servers
            ]
            self.assertEqual(
                fixture({"dns:NS:" + zone: {"Status": 0, "Answer": ns}}), 200
            )
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"],
                "awaiting_nameservers",
            )
            self.assertEqual(
                fixture(
                    {
                        zones: [
                            {
                                "id": "c" * 32,
                                "name": zone,
                                "status": "active",
                                "name_servers": servers,
                            }
                        ]
                    }
                ),
                200,
            )
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"], "upgrade_required"
            )
            self.assertEqual(admin.request(path)[1]["state"], "upgrade_required")
            postgres(f"""UPDATE odonto.subscriptions SET is_demonstration=false,
                test_site_paid_until=current_date+30 WHERE clinic_id='{demo}';""")
            self.assertEqual(fixture({custom + "/quota": {"used": 95}}), 200)
            status, quota = admin.request(path + "/verify", "POST")
            self.assertEqual((status, quota["code"]), (409, "domain_limit_reached"))
            self.assertEqual(fixture({custom + "/quota": {"used": 1}}), 200)
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"], "awaiting_tls"
            )
            self.assertEqual(admin.request(path)[1]["state"], "awaiting_tls")
            self.assertEqual(Client().request("/public/clinic-sites/" + host)[0], 404)
            edge = {
                "id": hashlib.sha256(host.encode()).hexdigest()[:32],
                "hostname": host,
                "status": "active",
                "custom_origin_server": "sites-dev.modoclinica.com",
                "ssl": {"status": "active"},
            }
            self.assertEqual(fixture({custom + "?hostname=" + host: [edge]}), 200)
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"], "linked"
            )
            self.assertEqual(
                admin.request(
                    "/clinic/site/draft",
                    "PUT",
                    {"name": "Clínica", "intro": "Teste", "layout": "clareza"},
                )[0],
                200,
            )
            self.assertEqual(admin.request("/clinic/site/publication", "POST")[0], 200)
            self.assertEqual(Client().request("/public/clinic-sites/" + host)[0], 200)
            self.assertEqual(admin.request(path)[1]["state"], "linked")
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"], "linked"
            )
            # A historical exit can leave a managed record behind. Its proof
            # must have been issued after the exit before the site can resolve.
            postgres(f"""
                INSERT INTO odonto.domain_exits
                    (id,clinic_id,hostname,kind,requested_at,requested_by,completed_at,completed_by,registrar_reference)
                VALUES ('{exit_id}','{demo}','{host}','transfer',NOW()-interval '1 hour','{admin_id}',
                    NOW()-interval '30 minutes','{operator_id}','synthetic-release');
                """)
            self.assertEqual(Client().request("/public/clinic-sites/" + host)[0], 200)
            postgres(
                f"UPDATE odonto.domain_exits SET completed_at=NOW() WHERE id='{exit_id}';"
            )
            self.assertEqual(Client().request("/public/clinic-sites/" + host)[0], 404)
        finally:
            postgres(f"""DELETE FROM odonto.domain_exits WHERE id='{exit_id}';
                DELETE FROM odonto.clinic_sites WHERE clinic_id='{demo}' AND hostname='{host}';
                DELETE FROM odonto.domain_onboarding WHERE clinic_id='{demo}' AND hostname='{host}';
                DELETE FROM odonto.managed_site_hosts WHERE clinic_id='{demo}' AND hostname='{host}';
                DELETE FROM odonto.demonstration_grants WHERE clinic_id='{demo}';
                UPDATE odonto.subscriptions SET is_demonstration=false,test_site_paid_until=NULL WHERE clinic_id='{demo}';""")
            fixture({custom + "/quota": {"used": 1}})

    def test_managed_cloudflare_dns_is_only_written_for_a_free_hostname(self):
        demo = "10000000-0000-4000-8000-000000000002"
        clinic = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        admin, _, _ = clinic.actor_client("admin", clinic_id=demo)
        grant = f"/operations/clinics/{demo}/demonstration"
        path = "/clinic/site/domain-request"
        zone = f"owned-{uuid4().hex}.example.test"
        host = "clinica." + zone
        zone_path = f"/client/v4/zones?name={zone}&account.id={'a' * 32}"
        record_path = f"/client/v4/zones/{'c' * 32}/dns_records?name={host}"
        edge_path = f"/client/v4/zones/{'b' * 32}/custom_hostnames?hostname={host}"
        edge_id = hashlib.sha256(host.encode()).hexdigest()[:32]
        edge = {
            "id": edge_id,
            "hostname": host,
            "status": "active",
            "custom_origin_server": "sites-dev.modoclinica.com",
            "ssl": {"status": "active"},
        }
        self.assertEqual(
            operator.request(
                grant,
                "PUT",
                {
                    "plan": "clinic",
                    "reason": "Zona própria",
                    "couponCode": "CORTESIA30",
                },
            )[0],
            200,
        )
        try:
            self.assertEqual(
                admin.request(path, "PUT", {"hostname": host, "mode": "connect"})[0],
                200,
            )
            self.assertEqual(fixture({zone_path: None}), 200)
            status, failure = admin.request(path + "/verify", "POST")
            self.assertEqual(
                (status, failure["code"]), (503, "domain_provider_unavailable")
            )
            self.assertEqual(
                fixture(
                    {
                        zone_path: [
                            {
                                "id": "c" * 32,
                                "name": zone,
                                "status": "active",
                                "name_servers": [],
                            }
                        ],
                        record_path: [
                            {"name": host, "type": "A", "content": "192.0.2.5"}
                        ],
                    }
                ),
                200,
            )
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"], "upgrade_required"
            )
            self.assertEqual(admin.request(path)[1]["state"], "upgrade_required")
            postgres(f"""UPDATE odonto.subscriptions SET is_demonstration=false,
                test_site_paid_until=current_date+30 WHERE clinic_id='{demo}';""")
            status, failure = admin.request(path + "/verify", "POST")
            self.assertEqual((status, failure["code"]), (409, "domain_dns_in_use"))
            self.assertEqual(
                fixture(
                    {
                        record_path: [],
                        edge_path: [
                            dict(edge, custom_origin_server="different.example.com")
                        ],
                    }
                ),
                200,
            )
            status, failure = admin.request(path + "/verify", "POST")
            self.assertEqual(
                (status, failure["code"]), (409, "domain_edge_already_exists")
            )
            self.assertEqual(fixture({edge_path: []}), 200)
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"], "awaiting_tls"
            )
            self.assertEqual(
                fixture(
                    {
                        edge_path: [
                            dict(edge, custom_origin_server="different.example.com")
                        ]
                    }
                ),
                200,
            )
            status, failure = admin.request(path + "/verify", "POST")
            self.assertEqual((status, failure["code"]), (409, "domain_origin_mismatch"))
            self.assertEqual(fixture({edge_path: [edge]}), 200)
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"], "linked"
            )
        finally:
            postgres(f"""DELETE FROM odonto.clinic_sites WHERE clinic_id='{demo}' AND hostname='{host}';
                DELETE FROM odonto.domain_onboarding WHERE clinic_id='{demo}' AND hostname='{host}';
                DELETE FROM odonto.managed_site_hosts WHERE clinic_id='{demo}' AND hostname='{host}';
                DELETE FROM odonto.demonstration_grants WHERE clinic_id='{demo}';
                UPDATE odonto.subscriptions SET is_demonstration=false,test_site_paid_until=NULL WHERE clinic_id='{demo}';""")

    def test_managed_external_domain_requires_the_actual_cname_even_with_tls_active(
        self,
    ):
        demo = "10000000-0000-4000-8000-000000000002"
        clinic = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        admin, _, _ = clinic.actor_client("admin", clinic_id=demo)
        grant = f"/operations/clinics/{demo}/demonstration"
        path = "/clinic/site/domain-request"
        host = f"clinica-{uuid4().hex}.example.test"
        edge_path = f"/client/v4/zones/{'b' * 32}/custom_hostnames?hostname={host}"
        edge = {
            "id": hashlib.sha256(host.encode()).hexdigest()[:32],
            "hostname": host,
            "status": "active",
            "custom_origin_server": "sites-dev.modoclinica.com",
            "ssl": {"status": "active"},
        }
        self.assertEqual(
            operator.request(
                grant,
                "PUT",
                {"plan": "clinic", "reason": "DNS externo", "couponCode": "CORTESIA30"},
            )[0],
            200,
        )
        try:
            _, claim = admin.request(path, "PUT", {"hostname": host, "mode": "connect"})
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"], "awaiting_txt"
            )
            proof = {
                "name": claim["txtName"] + ".",
                "type": 16,
                "data": json.dumps(claim["txtValue"]),
            }
            self.assertEqual(
                fixture(
                    {"dns:TXT:" + claim["txtName"]: {"Status": 0, "Answer": [proof]}}
                ),
                200,
            )
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"], "upgrade_required"
            )
            self.assertEqual(admin.request(path)[1]["state"], "upgrade_required")
            postgres(f"""UPDATE odonto.subscriptions SET is_demonstration=false,
                test_site_paid_until=current_date+30 WHERE clinic_id='{demo}';""")
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"], "awaiting_tls"
            )
            route_key = "dns:CNAME:" + host
            self.assertEqual(
                fixture(
                    {
                        edge_path: [edge],
                        route_key: {
                            "Status": 0,
                            "Answer": [
                                {
                                    "name": host + ".",
                                    "type": 5,
                                    "data": "other.example.com.",
                                }
                            ],
                        },
                    }
                ),
                200,
            )
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"], "awaiting_tls"
            )
            self.assertEqual(
                fixture(
                    {
                        route_key: {
                            "Status": 0,
                            "Answer": [
                                {
                                    "name": host + ".",
                                    "type": 5,
                                    "data": "sites-dev.modoclinica.com.",
                                }
                            ],
                        }
                    }
                ),
                200,
            )
            self.assertEqual(
                admin.request(path + "/verify", "POST")[1]["state"], "linked"
            )
        finally:
            postgres(f"""DELETE FROM odonto.clinic_sites WHERE clinic_id='{demo}' AND hostname='{host}';
                DELETE FROM odonto.domain_onboarding WHERE clinic_id='{demo}' AND hostname='{host}';
                DELETE FROM odonto.managed_site_hosts WHERE clinic_id='{demo}' AND hostname='{host}';
                DELETE FROM odonto.demonstration_grants WHERE clinic_id='{demo}';
                UPDATE odonto.subscriptions SET is_demonstration=false,test_site_paid_until=NULL WHERE clinic_id='{demo}';""")

    def test_V2_57_domain_claim_validates_dns_and_delegation(self):
        clinic = ClinicFixture()
        outsider = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        path = "/clinic/site/domain-request"
        operation = f"/operations/clinics/{clinic.clinic}/site/domain-request"
        zone = f"clinica-{uuid4().hex}.example.test"
        host = f"www.{zone}"
        start = {"hostname": host, "mode": "migrate", "zone": zone}
        servers = ["assigned-one.ns.cloudflare.com", "assigned-two.ns.cloudflare.com"]
        self.assertEqual(clinic.client.request(path), (204, None))
        for invalid in (
            dict(start, mode="wrong"),
            dict(start, zone="other.example.test"),
        ):
            self.assertEqual(clinic.client.request(path, "PUT", invalid)[0], 400)
        self.assertEqual(clinic.client.request(path + "/verify", "POST")[0], 404)
        status, claim = clinic.client.request(path, "PUT", start)
        self.assertEqual(status, 200, claim)
        self.assertEqual(claim["state"], "awaiting_txt")
        self.assertEqual(claim["txtName"], "_modoclinica." + zone)
        self.assertEqual(clinic.client.request(path, "PUT", start), (200, claim))
        self.assertEqual(outsider.client.request(path), (204, None))
        self.assertEqual(outsider.client.request(operation)[0], 403)
        self.assertEqual(operator.request(operation), (200, claim))
        assignment = {"zone": zone, "nameservers": servers}
        for invalid in (
            None,
            [None, "not-cloudflare.example.test"],
            ["single.ns.cloudflare.com"],
        ):
            self.assertEqual(
                operator.request(
                    operation + "/nameservers",
                    "PUT",
                    dict(assignment, nameservers=invalid),
                )[0],
                400,
            )
        self.assertEqual(
            operator.request(operation + "/nameservers", "PUT", assignment)[0], 409
        )
        self.assertEqual(
            clinic.client.request(path + "/verify", "POST")[1]["state"], "awaiting_txt"
        )
        proof = {
            "name": claim["txtName"] + ".",
            "type": 16,
            "data": json.dumps(claim["txtValue"]),
        }
        txt_key = "dns:TXT:" + claim["txtName"]
        ns_key = "dns:NS:" + zone
        self.assertEqual(fixture({txt_key: None}), 200)
        self.assertEqual(clinic.client.request(path + "/verify", "POST")[0], 503)
        self.assertEqual(clinic.client.request(path)[1]["state"], "awaiting_txt")
        self.assertEqual(
            fixture(
                {
                    txt_key: {
                        "Status": 0,
                        "Answer": [
                            dict(proof, name="wrong.example.test."),
                            dict(proof, type=5),
                        ],
                    }
                }
            ),
            200,
        )
        self.assertEqual(
            clinic.client.request(path + "/verify", "POST")[1]["state"], "awaiting_txt"
        )
        self.assertEqual(fixture({txt_key: {"Status": 0, "Answer": [proof]}}), 200)
        self.assertEqual(
            clinic.client.request(path + "/verify", "POST")[1]["state"], "awaiting_zone"
        )
        status, assigned = operator.request(
            operation + "/nameservers", "PUT", assignment
        )
        self.assertEqual(status, 200, assigned)
        self.assertEqual(assigned["nameservers"], servers)
        self.assertEqual(assigned["state"], "awaiting_nameservers")
        self.assertEqual(
            clinic.client.request(path + "/verify", "POST")[1]["state"],
            "awaiting_nameservers",
        )
        self.assertEqual(
            fixture(
                {
                    ns_key: {
                        "Status": 0,
                        "Answer": [
                            {"name": zone + ".", "type": 2, "data": server + "."}
                            for server in servers
                        ],
                    }
                }
            ),
            200,
        )
        self.assertEqual(
            clinic.client.request(path + "/verify", "POST")[1]["state"], "awaiting_edge"
        )
        self.assertEqual(Client().request("/public/clinic-sites/" + host)[0], 404)
        self.assertEqual(fixture({txt_key: {"Status": 3}}), 200)
        self.assertEqual(
            clinic.client.request(path + "/verify", "POST")[1]["state"], "awaiting_txt"
        )
        self.assertEqual(clinic.client.request(path, "DELETE")[0], 204)
        self.assertEqual(clinic.client.request(path, "DELETE")[0], 204)

    def test_V2_58_domain_registration_request_does_not_reserve_or_charge(self):
        clinic = ClinicFixture()
        path = "/clinic/site/domain-request"
        status, claim = clinic.client.request(
            path, "PUT", {"hostname": "nova-clinica.example.test", "mode": "register"}
        )
        self.assertEqual(status, 200, claim)
        self.assertEqual(claim["state"], "awaiting_quote")
        self.assertIsNone(claim["txtName"])
        self.assertIsNone(claim["txtValue"])
        self.assertEqual(clinic.client.request(path + "/verify", "POST")[0], 409)
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.domain_quotes WHERE clinic_id='{clinic.clinic}';"
            ),
            "0",
        )
        postgres(
            f"UPDATE odonto.domain_onboarding SET expires_at=now() WHERE clinic_id='{clinic.clinic}';"
        )
        self.assertEqual(clinic.client.request(path)[1]["state"], "expired")

    def test_BIL_05_provider_test_uses_the_paid_cycle_instead_of_simulated_debt(self):
        paid, simulation, initial = ClinicFixture(), ClinicFixture(), ClinicFixture()
        postgres(f"""
            UPDATE odonto.clinics SET time_zone='Pacific/Kiritimati' WHERE id='{paid.clinic}';
            UPDATE odonto.subscriptions SET test_paid_until=(now() AT TIME ZONE 'America/Sao_Paulo')::date-3,
                overdue_since=(now() AT TIME ZONE 'Pacific/Kiritimati')::date-7 WHERE clinic_id='{paid.clinic}';
            UPDATE odonto.subscriptions SET overdue_since=(now() AT TIME ZONE 'America/Sao_Paulo')::date-3
                WHERE clinic_id='{simulation.clinic}';
            """)
        self.assertEqual(
            [entry["kind"] for entry in await_notice(paid.client, "billing_grace_3")],
            ["billing_grace_3"],
        )
        self.assertEqual(notices(simulation.client), [])
        self.assertEqual(notices(initial.client), [])
        self.assertEqual(
            paid.client.request("/clinic/subscription")[1]["state"]["daysOverdue"],
            3,
        )

    def checkout(
        self, clinic, identifier, email="test_payer@testuser.com", addons=None
    ):
        return clinic.client.request(
            "/clinic/billing/checkout",
            "POST",
            {
                "id": str(identifier),
                "offerVersion": 2,
                "plan": "solo",
                "payerEmail": email,
                "addons": addons,
            },
        )

    def pending_checkout_for_cancellation(self, clinic, identifier):
        buyer = f"cancel_{identifier.hex}@testuser.com"
        contract = {
            "id": identifier.hex,
            "collector_id": 7,
            "external_reference": str(identifier),
            "status": "pending",
            "init_point": "https://www.mercadopago.com.br/subscriptions/checkout",
        }
        query = urlencode({"payer_email": buyer})
        self.assertEqual(
            fixture(
                {
                    f"/preapproval/search?{query}": {"results": [contract]},
                    f"/preapproval/{identifier.hex}": contract,
                }
            ),
            200,
        )
        status, started = self.checkout(clinic, identifier, buyer)
        self.assertEqual(status, 200, started)
        self.assertEqual(started["id"], str(identifier))
        if started["state"] == "review":
            postgres(
                f"UPDATE odonto.checkout_attempts SET reconcile_after=now() WHERE id='{identifier}';"
            )
        state = f"SELECT state FROM odonto.checkout_attempts WHERE id='{identifier}';"
        self.assertEqual(await_query(state, "pending"), "pending", started)

    def test_BIL_06_admin_cancel_is_idempotent_and_keeps_the_paid_period_until_confirmation(
        self,
    ):
        clinic, other = ClinicFixture(), ClinicFixture()
        reception, _, _ = clinic.actor_client("reception")
        identifier = uuid4()
        self.pending_checkout_for_cancellation(clinic, identifier)
        contract_path = f"/preapproval/{identifier.hex}"
        cancel_path = f"/clinic/billing/checkouts/{identifier}/cancel"
        checkout_path = "/clinic/billing/checkout"
        queue_state = f"SELECT state FROM odonto.checkout_cancellation_requests WHERE checkout_id='{identifier}';"
        payment = {
            "status": "approved",
            "live_mode": False,
            "collector_id": 7,
            "currency_id": "BRL",
            "transaction_amount": 79,
            "date_approved": datetime.now(UTC).isoformat(),
        }
        self.assertEqual(
            fixture(
                {
                    "/authorized_payments/9401": invoice_for(identifier.hex, 9402),
                    "/v1/payments/9402": payment,
                    f"/fixtures/cancel-behavior/{identifier.hex}": "still_pending",
                }
            ),
            200,
        )
        self.assertEqual(notify("9401"), 204)
        self.assertEqual(
            await_query(
                "SELECT state FROM odonto.checkout_provider_inbox WHERE resource_id='9401';",
                "applied",
            ),
            "applied",
        )
        paid_until = f"SELECT test_paid_until FROM odonto.subscriptions WHERE clinic_id='{clinic.clinic}';"
        original_period = postgres(paid_until)
        self.assertTrue(original_period)
        for actor, expected in ((Client(), 401), (reception, 403), (other.client, 404)):
            self.assertEqual(actor.request(cancel_path, "POST")[0], expected)
        self.assertEqual(postgres(queue_state), "")
        self.assertEqual(fixture_write_count(contract_path), 0)
        self.assertTrue(clinic.client.request(checkout_path)[1]["canCancel"])
        self.assertTrue(clinic.client.request(checkout_path)[1]["canManagePayment"])

        clients = [clinic.client.copy_session(), clinic.client.copy_session()]
        for actor in clients:
            actor.session_token = clinic.client.session_token
        with ThreadPoolExecutor(max_workers=2) as pool:
            requests = [
                pool.submit(actor.request, cancel_path, "POST") for actor in clients
            ]
            responses = [request.result(timeout=8) for request in requests]
        for status, pending in responses:
            self.assertEqual(
                (status, pending),
                (202, {"checkoutId": str(identifier), "state": "pending"}),
            )
        self.assertEqual(
            clients[0].response_headers.get("Location"), "/api/v1" + checkout_path
        )
        stable_pending = f"""
            SELECT (state='pending' AND attempts>0 AND next_attempt_at < now()+interval '10 seconds')::text
            FROM odonto.checkout_cancellation_requests WHERE checkout_id='{identifier}';
            """
        self.assertEqual(await_query(stable_pending, "true"), "true")
        self.assertGreaterEqual(fixture_write_count(contract_path), 1)
        self.assertEqual(
            clinic.client.request(checkout_path)[1]["cancellationState"], "pending"
        )
        self.assertNotIn("canCancel", clinic.client.request(checkout_path)[1])
        self.assertNotIn("canManagePayment", clinic.client.request(checkout_path)[1])
        self.assertEqual(clinic.client.request(checkout_path)[1]["state"], "approved")
        self.assertEqual(postgres(paid_until), original_period)
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.audit WHERE action='billing.checkout.cancellation_requested' AND object_id='{identifier}';"
            ),
            "1",
        )

        self.assertEqual(
            fixture({f"/fixtures/cancel-behavior/{identifier.hex}": "normal"}), 200
        )
        postgres(
            f"UPDATE odonto.checkout_cancellation_requests SET next_attempt_at=now() WHERE checkout_id='{identifier}';"
        )
        self.assertEqual(await_query(queue_state, "cancelled"), "cancelled")
        self.assertEqual(clinic.client.request(checkout_path)[1]["state"], "cancelled")
        self.assertEqual(
            clinic.client.request(checkout_path)[1]["cancellationState"], "cancelled"
        )
        self.assertNotIn("canCancel", clinic.client.request(checkout_path)[1])
        self.assertNotIn("canManagePayment", clinic.client.request(checkout_path)[1])
        self.assertEqual(postgres(paid_until), original_period)
        writes = fixture_write_count(contract_path)
        self.assertEqual(
            clinic.client.request(cancel_path, "POST"),
            (
                200,
                {"checkoutId": str(identifier), "state": "cancelled"},
            ),
        )
        self.assertEqual(fixture_write_count(contract_path), writes)

    def test_BIL_06_timeout_during_cancel_before_first_payment_is_reconciled_without_second_put(
        self,
    ):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(self.checkout(clinic, identifier)[1]["state"], "pending")
        checkout = "/clinic/billing/checkout"
        path = f"/clinic/billing/checkouts/{identifier}/cancel"
        contract_path = f"/preapproval/{identifier.hex}"
        self.assertEqual(
            fixture(
                {f"/fixtures/cancel-behavior/{identifier.hex}": "timeout_after_commit"}
            ),
            200,
        )
        self.assertEqual(clinic.client.request(path, "POST")[0], 202)
        pending_after_timeout = f"""
            SELECT (state='pending' AND attempts>=2)::text
            FROM odonto.checkout_cancellation_requests WHERE checkout_id='{identifier}';
            """
        self.assertEqual(await_query(pending_after_timeout, "true", timeout=26), "true")
        self.assertEqual(clinic.client.request(checkout)[1]["state"], "pending")
        self.assertEqual(fixture_write_count(contract_path), 1)

        queue = f"SELECT state FROM odonto.checkout_cancellation_requests WHERE checkout_id='{identifier}';"
        self.assertEqual(
            fixture({f"/fixtures/release-cancel-read/{identifier.hex}": True}), 200
        )
        self.assertEqual(await_query(queue, "cancelled"), "cancelled")
        self.assertEqual(fixture_write_count(contract_path), 1)
        self.assertEqual(clinic.client.request(checkout)[1]["state"], "cancelled")
        self.assertEqual(
            fixture(
                {
                    "/authorized_payments/9421": invoice_for(identifier.hex, 9422),
                    "/v1/payments/9422": {
                        "status": "approved",
                        "live_mode": False,
                        "collector_id": 7,
                        "currency_id": "BRL",
                        "transaction_amount": 79,
                        "date_approved": datetime.now(UTC).isoformat(),
                    },
                }
            ),
            200,
        )
        self.assertEqual(notify("9421"), 204)
        self.assertEqual(
            await_query(
                "SELECT state FROM odonto.checkout_provider_inbox WHERE resource_id='9421';",
                "review",
            ),
            "review",
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_test_payments WHERE checkout_id='{identifier}';"
            ),
            "0",
        )

    def test_BIL_06_cancel_reviews_identity_mismatch_before_writing_to_provider(self):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(
            self.checkout(clinic, identifier, "timeout@testuser.com")[1]["state"],
            "review",
        )
        path = f"/clinic/billing/checkouts/{identifier}/cancel"
        status, reason = clinic.client.request(path, "POST")
        self.assertEqual(
            (status, reason["code"]), (409, "checkout_cancellation_unavailable")
        )

        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(self.checkout(clinic, identifier)[1]["state"], "pending")
        path = f"/clinic/billing/checkouts/{identifier}/cancel"
        contract = f"/preapproval/{identifier.hex}"
        queue = f"SELECT state FROM odonto.checkout_cancellation_requests WHERE checkout_id='{identifier}';"
        remote = {
            "id": identifier.hex,
            "collector_id": 7,
            "status": "authorized",
            "external_reference": str(identifier),
        }
        self.assertEqual(
            fixture({contract: {**remote, "external_reference": str(uuid4())}}), 200
        )
        self.assertEqual(clinic.client.request(path, "POST")[0], 202)
        self.assertEqual(await_query(queue, "review"), "review")
        self.assertEqual(fixture_write_count(contract), 0)
        self.assertEqual(
            clinic.client.request("/clinic/billing/checkout")[1]["state"], "pending"
        )
        self.assertEqual(
            clinic.client.request("/clinic/billing/checkout")[1]["cancellationState"],
            "review",
        )
        self.assertTrue(
            clinic.client.request("/clinic/billing/checkout")[1]["canCancel"]
        )
        self.assertEqual(fixture({contract: remote}), 200)
        self.assertEqual(clinic.client.request(path, "POST")[0], 202)
        self.assertEqual(await_query(queue, "cancelled"), "cancelled")
        self.assertEqual(fixture_write_count(contract), 1)

    def test_BIL_06_confirmed_contract_callback_finishes_a_queued_cancellation_without_put(
        self,
    ):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(self.checkout(clinic, identifier)[1]["state"], "pending")
        contract = f"/preapproval/{identifier.hex}"
        self.assertEqual(
            fixture(
                {
                    contract: {
                        "id": identifier.hex,
                        "collector_id": 7,
                        "status": "cancelled",
                        "external_reference": str(identifier),
                    }
                }
            ),
            200,
        )
        postgres(
            f"INSERT INTO odonto.checkout_cancellation_requests (checkout_id,state,next_attempt_at) VALUES ('{identifier}','pending',now()+interval '10 minutes');"
        )
        self.assertEqual(notify(identifier.hex, topic="subscription_preapproval"), 204)
        state = f"SELECT state FROM odonto.checkout_attempts WHERE id='{identifier}';"
        self.assertEqual(await_query(state, "cancelled"), "cancelled")
        self.assertEqual(
            clinic.client.request("/clinic/billing/checkout")[1]["cancellationState"],
            "cancelled",
        )
        self.assertNotIn(
            "canCancel", clinic.client.request("/clinic/billing/checkout")[1]
        )
        previous = fixture_read_count(contract)
        postgres(
            f"UPDATE odonto.checkout_cancellation_requests SET next_attempt_at=now() WHERE checkout_id='{identifier}';"
        )
        queue = f"SELECT state FROM odonto.checkout_cancellation_requests WHERE checkout_id='{identifier}';"
        self.assertEqual(await_query(queue, "cancelled"), "cancelled")
        self.assertEqual(fixture_read_count(contract), previous)
        self.assertEqual(fixture_write_count(contract), 0)

    def test_BIL_06_restored_cancellation_without_a_provider_link_enters_review(self):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(self.checkout(clinic, identifier)[1]["state"], "pending")
        postgres(f"""
            BEGIN;
            UPDATE odonto.checkout_attempts SET provider_id=NULL,reconcile_after=now()+interval '10 minutes'
            WHERE id='{identifier}';
            INSERT INTO odonto.checkout_cancellation_requests (checkout_id,state,next_attempt_at)
            VALUES ('{identifier}','pending',now());
            COMMIT;
            """)
        queue = f"SELECT state FROM odonto.checkout_cancellation_requests WHERE checkout_id='{identifier}';"
        self.assertEqual(await_query(queue, "review"), "review")
        current = clinic.client.request("/clinic/billing/checkout")[1]
        self.assertEqual(
            (current["state"], current["cancellationState"]), ("pending", "review")
        )
        self.assertNotIn("canCancel", current)
        path = f"/clinic/billing/checkouts/{identifier}/cancel"
        status, problem = clinic.client.request(path, "POST")
        self.assertEqual(
            (status, problem["code"]), (409, "checkout_cancellation_unavailable")
        )
        self.assertEqual(fixture_write_count(f"/preapproval/{identifier.hex}"), 0)

    def test_BIL_01_hosted_checkout_is_test_only_and_uncertain_results_are_retained(
        self,
    ):
        clinic = ClinicFixture()
        path = "/clinic/billing/checkout"
        self.assertEqual(clinic.client.request(path)[0], 204)
        self.assertEqual(
            self.checkout(clinic, uuid4(), "real@example.test")[1]["code"],
            "test_payer_required",
        )
        identifier = uuid4()
        self.assertEqual(
            self.checkout(clinic, identifier, "timeout@testuser.com")[1]["state"],
            "review",
        )
        status, result = self.checkout(clinic, uuid4(), "timeout@testuser.com")
        self.assertEqual(status, 200)
        self.assertEqual(
            (result["id"], result["state"], result["checkoutUrl"]),
            (str(identifier), "review", None),
        )

    def test_BIL_04_accepted_event_survives_provider_delay_and_deduplicates_payment(
        self,
    ):
        clinic, other = ClinicFixture(), ClinicFixture()
        identifier = uuid4()
        path = "/clinic/billing/checkout"
        self.assertEqual(
            clinic.client.request("/clinic/subscription")[1]["cardPublicKey"],
            "fixture-public-key",
        )
        order = {
            "id": str(identifier),
            "offerVersion": 2,
            "plan": "solo",
            "payerEmail": "test_payer@testuser.com",
        }
        for invalid in ("invalid!", "x" * 257, "fixture_token_invalid!"):
            status, problem = clinic.client.request(
                path, "POST", {**order, "cardToken": invalid}
            )
            self.assertEqual(
                (status, problem["code"]), (400, "invalid_checkout_card_token")
            )
        status, refused = clinic.client.request(
            path,
            "POST",
            {**order, "id": str(uuid4()), "cardToken": "fixture-token-declined"},
        )
        self.assertEqual((status, refused["state"]), (200, "rejected"))
        authorized = {**order, "cardToken": "fixture_token_approved"}
        status, checkout = clinic.client.request(path, "POST", authorized)
        self.assertEqual(status, 200)
        self.assertEqual(checkout["state"], "pending")
        self.assertIsNone(checkout["checkoutUrl"])
        self.assertEqual(
            clinic.client.request(path, "POST", authorized), (200, checkout)
        )
        status, problem = clinic.client.request(path, "POST", order)
        self.assertEqual((status, problem["code"]), (409, "checkout_in_progress"))
        self.assertEqual(other.client.request("/clinic/billing/checkout")[0], 204)
        self.assertEqual(notify("1901", secret="wrong-fixture-secret"), 403)
        self.assertEqual(notify("1901", topic="unsupported_topic"), 204)
        self.assertEqual(notify("1901"), 204)
        self.assertEqual(notify("1901"), 204)
        evidence = "SELECT result FROM odonto.checkout_provider_inbox WHERE resource_id='1901';"
        self.assertEqual(
            await_query(evidence, "invoice_unavailable"), "invoice_unavailable"
        )
        count = f"SELECT count(*) FROM odonto.checkout_test_payments WHERE checkout_id='{identifier}';"
        self.assertEqual(postgres(count), "0")
        approved_at = datetime.now(timezone(timedelta(hours=-4))).isoformat()
        self.assertEqual(
            fixture(
                {
                    "/authorized_payments/1901": invoice_for(identifier.hex, 1911),
                    "/v1/payments/1911": {
                        "status": "approved",
                        "live_mode": True,
                        "payer": {"email": "test_payer@testuser.com"},
                        "collector_id": 7,
                        "currency_id": "BRL",
                        "transaction_amount": 79,
                        "date_approved": approved_at,
                    },
                }
            ),
            200,
        )
        self.assertEqual(await_query(count, "1"), "1")
        self.assertEqual(
            postgres(
                f"SELECT (approved_at='{approved_at}'::timestamptz)::text "
                f"FROM odonto.checkout_test_payments WHERE checkout_id='{identifier}';"
            ),
            "true",
        )
        self.assertEqual(notify("1901"), 204)
        self.assertEqual(
            fixture({"/authorized_payments/1902": invoice_for(identifier.hex, 1911)}),
            200,
        )
        self.assertEqual(notify("1902"), 204)
        self.assertEqual(
            await_query(
                "SELECT state FROM odonto.checkout_provider_inbox WHERE resource_id='1902';",
                "applied",
            ),
            "applied",
        )
        self.assertEqual(postgres(count), "1")
        deadline = monotonic() + 10
        while True:
            results = mailbox("search?query=to:billing-test@example.test")
            receipts = [
                letter
                for row in results.get("messages", [])
                if str(identifier)
                in (letter := mailbox(f"message/{row['ID']}"))["Text"]
            ]
            if receipts or monotonic() >= deadline:
                break
            sleep(0.2)
        self.assertEqual(len(receipts), 1)
        self.assertEqual(receipts[0]["Subject"], "[SIMULAÇÃO] Nota fiscal de teste")
        self.assertIn("Sem valor fiscal", receipts[0]["Text"])
        self.assertEqual(
            clinic.client.request("/clinic/subscription")[1]["plan"]["code"], "solo"
        )
        self.assertEqual(
            other.client.request("/clinic/subscription")[1]["plan"]["code"], "clinic"
        )

    def test_BIL_04_review_keeps_real_or_mismatched_payments_out_of_test_access(self):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(self.checkout(clinic, identifier)[1]["state"], "pending")
        for index, change in enumerate(
            (
                {"live_mode": True},
                {"live_mode": True, "payer": {"email": "another@testuser.com"}},
                {"live_mode": None},
                {"collector_id": 8},
                {"currency_id": "USD"},
                {"transaction_amount": 80},
                {"date_approved": None},
                {"date_approved": (datetime.now(UTC) + timedelta(hours=1)).isoformat()},
            ),
            start=2901,
        ):
            receipt = invoice_for(identifier.hex, index + 10)
            payment = {
                "status": "approved",
                "live_mode": False,
                "collector_id": 7,
                "currency_id": "BRL",
                "transaction_amount": 79,
                "date_approved": datetime.now(UTC).isoformat(),
                **change,
            }
            self.assertEqual(
                fixture(
                    {
                        f"/authorized_payments/{index}": receipt,
                        f"/v1/payments/{index + 10}": payment,
                    }
                ),
                200,
            )
            self.assertEqual(notify(str(index)), 204)
        outcome = "SELECT count(*) FROM odonto.checkout_provider_inbox WHERE resource_id BETWEEN '2901' AND '2908' AND state='review';"
        self.assertEqual(await_query(outcome, "8"), "8")
        self.assertEqual(
            clinic.client.request("/clinic/billing/checkout")[1]["state"], "pending"
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_test_payments WHERE checkout_id='{identifier}';"
            ),
            "0",
        )

    def test_BIL_02_callback_recovers_the_reference_from_an_uncertain_checkout(self):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(
            self.checkout(clinic, identifier, "timeout@testuser.com")[1]["state"],
            "review",
        )
        fake_provider_id = "fixturecontract3101"
        receipt = invoice_for(fake_provider_id, 3111)
        payment = {
            "status": "approved",
            "live_mode": False,
            "collector_id": 7,
            "currency_id": "BRL",
            "transaction_amount": 79,
            "date_approved": datetime.now(UTC).isoformat(),
        }
        self.assertEqual(
            fixture(
                {
                    "/authorized_payments/3101": receipt,
                    "/v1/payments/3111": payment,
                    f"/preapproval/{fake_provider_id}": {
                        "id": fake_provider_id,
                        "collector_id": 7,
                        "external_reference": str(identifier),
                    },
                }
            ),
            200,
        )
        self.assertEqual(notify("3101"), 204)
        outcome = (
            "SELECT state FROM odonto.checkout_provider_inbox WHERE resource_id='3101';"
        )
        self.assertEqual(await_query(outcome, "applied"), "applied")
        self.assertEqual(
            clinic.client.request("/clinic/billing/checkout")[1]["state"], "approved"
        )
        self.assertEqual(
            postgres(
                f"SELECT provider_id FROM odonto.checkout_attempts WHERE id='{identifier}';"
            ),
            fake_provider_id,
        )

    def test_BIL_02_card_form_recovers_an_authorized_contract_without_resending_token(
        self,
    ):
        clinic = ClinicFixture()
        identifier = uuid4()
        path = "/clinic/billing/checkout"
        order = {
            "id": str(identifier),
            "offerVersion": 2,
            "plan": "solo",
            "payerEmail": "timeout@testuser.com",
            "cardToken": "fixture_token_approved",
        }
        self.assertEqual(
            clinic.client.request(path, "POST", order)[1]["state"], "review"
        )
        contract = {
            "id": identifier.hex,
            "collector_id": 7,
            "external_reference": str(identifier),
            "status": "authorized",
        }
        self.assertEqual(
            fixture(
                {
                    "/preapproval/search?payer_email=timeout%40testuser.com": {
                        "results": [contract]
                    }
                }
            ),
            200,
        )
        postgres(
            f"UPDATE odonto.checkout_attempts SET reconcile_after=now() WHERE id='{identifier}';"
        )
        self.assertEqual(
            await_query(
                f"SELECT state FROM odonto.checkout_attempts WHERE id='{identifier}';",
                "pending",
            ),
            "pending",
        )
        self.assertIsNone(clinic.client.request(path)[1]["checkoutUrl"])
        self.assertEqual(
            clinic.client.request(path, "POST", order)[1]["state"], "pending"
        )

    def test_BIL_02_periodic_checkout_recovery_reuses_the_authoritative_hosted_link(
        self,
    ):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(
            self.checkout(clinic, identifier, "timeout@testuser.com")[1]["state"],
            "review",
        )
        target = "/preapproval/search?payer_email=timeout%40testuser.com"
        result = {
            "id": identifier.hex,
            "collector_id": 7,
            "external_reference": str(identifier),
            "status": "pending",
            "init_point": f"https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id={identifier.hex}",
        }
        self.assertEqual(
            fixture(
                {target: {"results": [result, {**result, "id": "duplicatefixture"}]}}
            ),
            200,
        )
        postgres(
            f"UPDATE odonto.checkout_attempts SET reconcile_after=now()-interval '1 minute' WHERE id='{identifier}';"
        )
        next_run = f"SELECT (reconcile_after>now())::text FROM odonto.checkout_attempts WHERE id='{identifier}';"
        self.assertEqual(await_query(next_run, "true"), "true")
        self.assertEqual(
            clinic.client.request("/clinic/billing/checkout")[1]["state"], "review"
        )
        self.assertEqual(
            fixture(
                {
                    target: {
                        "results": [
                            {**result, "external_reference": "invalid"},
                            {**result, "external_reference": str(uuid4())},
                            {**result, "collector_id": 8},
                            result,
                        ]
                    }
                }
            ),
            200,
        )
        postgres(
            f"UPDATE odonto.checkout_attempts SET reconcile_after=now()-interval '1 minute' WHERE id='{identifier}';"
        )
        self.assertEqual(
            await_query(
                f"SELECT state FROM odonto.checkout_attempts WHERE id='{identifier}';",
                "pending",
            ),
            "pending",
        )
        retry = self.checkout(clinic, uuid4(), "timeout@testuser.com")[1]
        self.assertEqual(
            (retry["id"], retry["checkoutUrl"]), (str(identifier), result["init_point"])
        )

    def test_BIL_02_late_checkout_response_cannot_replace_reconciled_or_removed_attempt(
        self,
    ):
        for outcome in ("approved", "removed"):
            with self.subTest(outcome=outcome):
                clinic = ClinicFixture()
                identifier = uuid4()
                state = f"SELECT state FROM odonto.checkout_attempts WHERE id='{identifier}';"
                with ThreadPoolExecutor(max_workers=1) as pool:
                    pending = pool.submit(
                        self.checkout, clinic, identifier, "controlled@testuser.com"
                    )
                    try:
                        self.assertEqual(await_query(state, "creating"), "creating")
                        self.assertEqual(
                            postgres(f"""
                            SELECT (reconcile_after >= created_at + interval '30 seconds')::text
                            FROM odonto.checkout_attempts WHERE id='{identifier}';
                            """),
                            "true",
                        )
                        if outcome == "approved":
                            payment = {
                                "status": "approved",
                                "live_mode": False,
                                "collector_id": 7,
                                "currency_id": "BRL",
                                "transaction_amount": 79,
                                "date_approved": datetime.now(UTC).isoformat(),
                            }
                            self.assertEqual(
                                fixture(
                                    {
                                        "/authorized_payments/9201": invoice_for(
                                            identifier.hex, 9202
                                        ),
                                        "/v1/payments/9202": payment,
                                        f"/preapproval/{identifier.hex}": {
                                            "id": identifier.hex,
                                            "collector_id": 7,
                                            "external_reference": str(identifier),
                                            "status": "authorized",
                                        },
                                    }
                                ),
                                200,
                            )
                            self.assertEqual(notify("9201"), 204)
                            self.assertEqual(await_query(state, "approved"), "approved")
                        else:
                            postgres(
                                f"DELETE FROM odonto.checkout_attempts WHERE id='{identifier}';"
                            )
                    finally:
                        self.assertEqual(
                            fixture({f"/fixtures/release/{identifier.hex}": True}), 200
                        )
                    status, result = pending.result(timeout=8)

                if outcome == "approved":
                    self.assertEqual(
                        (status, result["id"], result["state"]),
                        (200, str(identifier), "approved"),
                    )
                    self.assertEqual(postgres(state), "approved")
                else:
                    self.assertEqual((status, result["code"]), (404, "not_found"))
                    self.assertEqual(postgres(state), "")

    def test_BIL_04_periodic_reconciliation_recovers_an_invoice_without_webhook(self):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(self.checkout(clinic, identifier)[1]["state"], "pending")
        self.assertEqual(
            fixture(
                {
                    f"/authorized_payments/search?preapproval_id={identifier.hex}": {
                        "results": [
                            {"id": 5101, "preapproval_id": identifier.hex},
                            {"id": 5101, "preapproval_id": identifier.hex},
                            {"id": 5102, "preapproval_id": "different-checkout"},
                            {"id": 0, "preapproval_id": identifier.hex},
                        ]
                    },
                    "/authorized_payments/5101": invoice_for(identifier.hex, 5111),
                    "/v1/payments/5111": {
                        "status": "approved",
                        "live_mode": False,
                        "collector_id": 7,
                        "currency_id": "BRL",
                        "transaction_amount": 79,
                        "date_approved": datetime.now(UTC).isoformat(),
                    },
                }
            ),
            200,
        )
        postgres(
            f"UPDATE odonto.checkout_attempts SET reconcile_after=now() WHERE id='{identifier}';"
        )
        self.assertEqual(
            await_query(
                "SELECT state FROM odonto.checkout_provider_inbox WHERE resource_id='5101';",
                "applied",
            ),
            "applied",
        )
        self.assertEqual(
            postgres(
                "SELECT count(*) FROM odonto.checkout_provider_inbox WHERE resource_id IN ('5102','0');"
            ),
            "0",
        )
        self.assertEqual(
            clinic.client.request("/clinic/billing/checkout")[1]["state"], "approved"
        )

    def test_BIL_04_periodic_poll_recovers_after_unusable_provider_responses(self):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(
            self.checkout(clinic, identifier, "timeout@testuser.com")[1]["state"],
            "review",
        )
        target = "/preapproval/search?payer_email=timeout%40testuser.com"
        due = f"UPDATE odonto.checkout_attempts SET reconcile_after=now() WHERE id='{identifier}';"
        state = f"SELECT state FROM odonto.checkout_attempts WHERE id='{identifier}';"
        contract = {
            "id": identifier.hex,
            "collector_id": 7,
            "external_reference": str(identifier),
            "status": "authorized",
            "init_point": "https://www.mercadopago.com.br/subscriptions/checkout",
        }
        for payload in (
            [],
            None,
            {"results": None},
            {"results": [{**contract, "id": ""}]},
            {"results": [{**contract, "status": "cancelled"}]},
            {
                "results": [
                    {**contract, "init_point": "https://invalid.example.test/checkout"}
                ]
            },
        ):
            with self.subTest(payload=payload):
                before = fixture_read_count(target)
                self.assertEqual(fixture({target: payload}), 200)
                postgres(due)
                await_fixture_read(target, before)
                self.assertEqual(postgres(state), "review")

        self.assertEqual(fixture({target: {"results": [contract]}}), 200)
        postgres(due)
        self.assertEqual(await_query(state, "pending"), "pending")
        self.assertEqual(
            postgres(
                f"SELECT provider_id FROM odonto.checkout_attempts WHERE id='{identifier}';"
            ),
            identifier.hex,
        )

    def test_BIL_06_unknown_or_conflicting_cancellations_leave_existing_checkout_untouched(
        self,
    ):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.pending_checkout_for_cancellation(clinic, identifier)
        cases = {
            "fixturemissingcancel": "checkout_unavailable",
            "fixtureorphanedcancel": "checkout_unavailable",
            "fixtureconflictingcancel": "checkout_reference_mismatch",
        }
        self.assertEqual(
            fixture(
                {
                    "/preapproval/fixtureorphanedcancel": {
                        "id": "fixtureorphanedcancel",
                        "collector_id": 7,
                        "status": "cancelled",
                    },
                    "/preapproval/fixtureconflictingcancel": {
                        "id": "fixtureconflictingcancel",
                        "collector_id": 7,
                        "status": "cancelled",
                        "external_reference": str(identifier),
                    },
                }
            ),
            200,
        )
        for id_, reason in cases.items():
            self.assertEqual(notify(id_, topic="subscription_preapproval"), 204)
            result = f"SELECT result FROM odonto.checkout_provider_inbox WHERE resource_id='{id_}';"
            self.assertEqual(await_query(result, reason), reason)
        self.assertEqual(
            postgres(
                f"SELECT state || ':' || provider_id FROM odonto.checkout_attempts WHERE id='{identifier}';"
            ),
            f"pending:{identifier.hex}",
        )

    def test_BIL_03_provider_approval_cannot_charge_a_clinic_marked_for_demonstration(
        self,
    ):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(self.checkout(clinic, identifier)[1]["state"], "pending")
        postgres(
            f"UPDATE odonto.subscriptions SET is_demonstration=true WHERE clinic_id='{clinic.clinic}';"
        )
        status, denied = clinic.client.request(
            f"/clinic/billing/checkouts/{identifier}/cancel", "POST"
        )
        self.assertEqual(
            (status, denied["code"]), (409, "demonstration_billing_disabled")
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_cancellation_requests WHERE checkout_id='{identifier}';"
            ),
            "0",
        )
        self.assertEqual(
            fixture(
                {
                    "/authorized_payments/9301": invoice_for(identifier.hex, 9302),
                    "/v1/payments/9302": {
                        "status": "approved",
                        "live_mode": False,
                        "collector_id": 7,
                        "currency_id": "BRL",
                        "transaction_amount": 79,
                        "date_approved": datetime.now(UTC).isoformat(),
                    },
                }
            ),
            200,
        )
        self.assertEqual(notify("9301"), 204)
        self.assertEqual(
            await_query(
                "SELECT result FROM odonto.checkout_provider_inbox WHERE resource_id='9301';",
                "demonstration_billing_disabled",
            ),
            "demonstration_billing_disabled",
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_test_payments WHERE checkout_id='{identifier}';"
            ),
            "0",
        )
        self.assertEqual(
            clinic.client.request("/clinic/billing/checkout")[1]["state"], "pending"
        )

    def test_BIL_04_transient_invoice_failures_enter_review_after_the_retry_limit(self):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(self.checkout(clinic, identifier)[1]["state"], "pending")
        now = datetime.now(UTC)
        payment = {
            "status": "approved",
            "live_mode": False,
            "collector_id": 7,
            "currency_id": "BRL",
            "transaction_amount": 79,
            "date_approved": now.isoformat(),
        }
        evidence = {
            "7101": "payment_unavailable",
            "7102": "checkout_unavailable",
            "7103": "payment_not_approved",
            "7104": "billing_cycle_in_future",
            "7105": "provider_unavailable",
        }
        self.assertEqual(
            fixture(
                {
                    "/authorized_payments/7101": invoice_for(identifier.hex, 7111),
                    "/authorized_payments/7102": invoice_for("unlinkedfixture", 7112),
                    "/v1/payments/7112": payment,
                    "/authorized_payments/7103": invoice_for(identifier.hex, 7113),
                    "/v1/payments/7113": {**payment, "status": "pending"},
                    "/authorized_payments/7104": invoice_for(
                        identifier.hex, 7114, now + timedelta(days=5)
                    ),
                    "/v1/payments/7114": payment,
                    "/authorized_payments/7105": {"payment": {"id": []}},
                }
            ),
            200,
        )
        for event in evidence:
            self.assertEqual(notify(event), 204)
        for event, reason in evidence.items():
            filter_sql = (
                f"topic='subscription_authorized_payment' AND resource_id='{event}'"
            )
            self.assertEqual(
                await_query(
                    f"SELECT result FROM odonto.checkout_provider_inbox WHERE {filter_sql};",
                    reason,
                ),
                reason,
            )
            postgres(
                f"UPDATE odonto.checkout_provider_inbox SET attempts=11,next_attempt_at=now() WHERE {filter_sql};"
            )
        outcome = "SELECT count(*) FROM odonto.checkout_provider_inbox WHERE resource_id BETWEEN '7101' AND '7105' AND state='review';"
        self.assertEqual(await_query(outcome, "5"), "5")
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_test_payments WHERE checkout_id='{identifier}';"
            ),
            "0",
        )

    def test_V2_45_site_uses_the_snapshotted_total_and_an_old_cycle_cannot_shorten_access(
        self,
    ):
        clinic = ClinicFixture()
        identifier = uuid4()
        status, checkout = self.checkout(clinic, identifier, addons=["site"])
        self.assertEqual(
            (status, checkout["state"], checkout["amountCents"]),
            (200, "pending", 12800),
        )
        target = os.environ["MODO_TEST_PROVIDER_URL"] + f"/preapproval/{identifier.hex}"
        request = Request(target, headers={"Authorization": "Bearer fixture-token"})
        with urlopen(request, timeout=5) as response:
            self.assertEqual(
                json.load(response)["auto_recurring"],
                {
                    "frequency": 1,
                    "frequency_type": "months",
                    "transaction_amount": 128,
                    "currency_id": "BRL",
                },
            )
        saved = f"SELECT test_site_paid_until FROM odonto.subscriptions WHERE clinic_id='{clinic.clinic}';"
        now = datetime.now(UTC)
        expected = None
        for number, amount, date_, result in (
            (9441, 79, now, "review"),
            (9442, 128, now, "applied"),
            (9443, 128, now - timedelta(days=65), "applied"),
        ):
            payment_id = number + 10
            self.assertEqual(
                fixture(
                    {
                        f"/authorized_payments/{number}": invoice_for(
                            identifier.hex, payment_id, date_
                        ),
                        f"/v1/payments/{payment_id}": {
                            "status": "approved",
                            "live_mode": False,
                            "collector_id": 7,
                            "currency_id": "BRL",
                            "transaction_amount": amount,
                            "date_approved": now.isoformat(),
                        },
                    }
                ),
                200,
            )
            self.assertEqual(notify(str(number)), 204)
            outcome = f"SELECT state FROM odonto.checkout_provider_inbox WHERE resource_id='{number}';"
            self.assertEqual(await_query(outcome, result), result)
            if number == 9441:
                self.assertEqual(postgres(saved), "")
            elif number == 9442:
                expected = postgres(saved)
                self.assertTrue(expected)
            else:
                self.assertEqual(postgres(saved), expected)
        self.assertEqual(
            postgres(
                f"SELECT concat_ws(':',offer_version,amount_cents,site_monthly_cents) FROM odonto.checkout_attempts WHERE id='{identifier}';"
            ),
            "2:12800:4900",
        )

    def test_BIL_05_renewal_reactivates_and_an_old_cycle_never_shortens_access(self):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(self.checkout(clinic, identifier)[1]["state"], "pending")
        now = datetime.now(UTC)
        for number, debit in (
            (4101, now - timedelta(days=65)),
            (4102, now),
            (4103, now - timedelta(days=105)),
        ):
            payment_id = number + 10
            payment = {
                "status": "approved",
                "live_mode": False,
                "collector_id": 7,
                "currency_id": "BRL",
                "transaction_amount": 79,
                "date_approved": now.isoformat(),
            }
            self.assertEqual(
                fixture(
                    {
                        f"/authorized_payments/{number}": invoice_for(
                            identifier.hex, payment_id, debit
                        ),
                        f"/v1/payments/{payment_id}": payment,
                    }
                ),
                200,
            )
            self.assertEqual(notify(str(number)), 204)
            outcome = f"SELECT state FROM odonto.checkout_provider_inbox WHERE resource_id='{number}';"
            self.assertEqual(await_query(outcome, "applied"), "applied")
            state = clinic.client.request("/clinic/subscription")[1]["state"]
            self.assertEqual(state["code"], "suspended" if number == 4101 else "active")

        status, retried = self.checkout(clinic, uuid4())
        self.assertEqual((status, retried["id"]), (200, str(identifier)))
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_attempts WHERE clinic_id='{clinic.clinic}';"
            ),
            "1",
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_test_payments WHERE checkout_id='{identifier}';"
            ),
            "3",
        )

    def test_BIL_06_cancellation_requires_authoritative_status_and_keeps_the_paid_period(
        self,
    ):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(self.checkout(clinic, identifier)[1]["state"], "pending")
        path = f"/preapproval/{identifier.hex}"
        state = f"SELECT result FROM odonto.checkout_provider_inbox WHERE topic='subscription_preapproval' AND resource_id='{identifier.hex}';"
        contract = {"id": identifier.hex, "collector_id": 7, "status": "authorized"}
        payment = {
            "status": "approved",
            "live_mode": False,
            "collector_id": 7,
            "currency_id": "BRL",
            "transaction_amount": 79,
            "date_approved": datetime.now(UTC).isoformat(),
        }
        self.assertEqual(
            fixture(
                {
                    path: contract,
                    "/authorized_payments/6101": invoice_for(identifier.hex, 6111),
                    "/v1/payments/6111": payment,
                }
            ),
            200,
        )
        self.assertEqual(notify(identifier.hex, topic="subscription_preapproval"), 204)
        self.assertEqual(await_query(state, "checkout_observed"), "checkout_observed")
        self.assertEqual(
            clinic.client.request("/clinic/billing/checkout")[1]["state"], "pending"
        )
        self.assertEqual(notify("6101"), 204)
        self.assertEqual(
            await_query(
                "SELECT state FROM odonto.checkout_provider_inbox WHERE resource_id='6101';",
                "applied",
            ),
            "applied",
        )
        paid_period = f"SELECT test_paid_until FROM odonto.subscriptions WHERE clinic_id='{clinic.clinic}';"
        before = postgres(paid_period)
        self.assertTrue(before)
        self.assertEqual(
            fixture({path: {**contract, "status": "canceled", "collector_id": 8}}), 200
        )
        self.assertEqual(notify(identifier.hex, topic="subscription_preapproval"), 204)
        self.assertEqual(
            await_query(state, "checkout_reference_mismatch"),
            "checkout_reference_mismatch",
        )
        self.assertEqual(
            clinic.client.request("/clinic/billing/checkout")[1]["state"], "approved"
        )
        self.assertEqual(fixture({path: {**contract, "status": "canceled"}}), 200)
        self.assertEqual(notify(identifier.hex, topic="subscription_preapproval"), 204)
        self.assertEqual(await_query(state, "checkout_cancelled"), "checkout_cancelled")
        self.assertEqual(
            clinic.client.request("/clinic/billing/checkout")[1]["state"], "cancelled"
        )
        self.assertEqual(postgres(paid_period), before)
        replacement = uuid4()
        self.assertEqual(self.checkout(clinic, replacement)[1]["id"], str(replacement))
        past = datetime.now(UTC) - timedelta(days=40)
        self.assertEqual(
            fixture(
                {
                    "/authorized_payments/6102": invoice_for(
                        identifier.hex, 6112, past
                    ),
                    "/v1/payments/6112": payment,
                }
            ),
            200,
        )
        self.assertEqual(notify("6102"), 204)
        self.assertEqual(
            await_query(
                "SELECT state FROM odonto.checkout_provider_inbox WHERE resource_id='6102';",
                "review",
            ),
            "review",
        )
        self.assertEqual(postgres(paid_period), before)

    def test_BIL_06_cancellation_recovers_and_closes_an_unlinked_checkout(self):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(
            self.checkout(clinic, identifier, "timeout@testuser.com")[1]["state"],
            "review",
        )
        provider_id = "fixtureabandonedcheckout"
        contract = {
            "id": provider_id,
            "collector_id": 7,
            "status": "cancelled",
            "external_reference": str(identifier),
        }
        self.assertEqual(fixture({f"/preapproval/{provider_id}": contract}), 200)
        self.assertEqual(notify(provider_id, topic="subscription_preapproval"), 204)
        state = f"SELECT state FROM odonto.checkout_attempts WHERE id='{identifier}';"
        self.assertEqual(await_query(state, "cancelled"), "cancelled")
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_test_payments WHERE checkout_id='{identifier}';"
            ),
            "0",
        )
        replacement = uuid4()
        self.assertEqual(self.checkout(clinic, replacement)[1]["id"], str(replacement))

    def test_BIL_02_invalid_provider_response_preserves_one_attempt(self):
        clinic = ClinicFixture()
        identifier = uuid4()
        for attempt in (identifier, uuid4()):
            status, checkout = self.checkout(clinic, attempt, "malformed@testuser.com")
            self.assertEqual(
                (status, checkout["id"], checkout["state"]),
                (200, str(identifier), "review"),
            )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_attempts WHERE clinic_id='{clinic.clinic}';"
            ),
            "1",
        )

    def test_BIL_04_rejects_providers_that_cannot_prove_their_checkout_reference(self):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(
            self.checkout(clinic, identifier, "timeout@testuser.com")[1]["state"],
            "review",
        )
        paid = {
            "status": "approved",
            "live_mode": False,
            "collector_id": 7,
            "currency_id": "BRL",
            "transaction_amount": 79,
            "date_approved": datetime.now(UTC).isoformat(),
        }
        cases = (
            ("checkout_reference_mismatch", {"id": "unrelated"}),
            ("checkout_reference_mismatch", {"collector_id": 8}),
            ("checkout_reference_mismatch", {"external_reference": ""}),
            ("checkout_cancelled", {"status": "cancelled"}),
            ("unknown_checkout", {"external_reference": str(uuid4())}),
        )
        for number, (reason, change) in enumerate(cases, start=8101):
            contract_id = f"unlinkedcontract{number}"
            payment_id = number + 10
            self.assertEqual(
                fixture(
                    {
                        f"/preapproval/{contract_id}": {
                            "id": contract_id,
                            "collector_id": 7,
                            "external_reference": str(identifier),
                            **change,
                        },
                        f"/authorized_payments/{number}": invoice_for(
                            contract_id, payment_id
                        ),
                        f"/v1/payments/{payment_id}": paid,
                    }
                ),
                200,
            )
            self.assertEqual(notify(str(number)), 204)
            state = f"SELECT result FROM odonto.checkout_provider_inbox WHERE resource_id='{number}' AND state='review';"
            self.assertEqual(await_query(state, reason), reason)
        self.assertEqual(
            clinic.client.request("/clinic/billing/checkout")[1]["state"], "review"
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_test_payments WHERE checkout_id='{identifier}';"
            ),
            "0",
        )

    def test_BIL_07_reversal_opens_review_without_billing_again_or_changing_access(
        self,
    ):
        clinic = ClinicFixture()
        identifier = uuid4()
        self.assertEqual(self.checkout(clinic, identifier)[1]["state"], "pending")
        payment_path = "/v1/payments/9111"
        approved = {
            "status": "approved",
            "live_mode": False,
            "collector_id": 7,
            "currency_id": "BRL",
            "transaction_amount": 79,
            "date_approved": datetime.now(UTC).isoformat(),
        }
        self.assertEqual(
            fixture(
                {
                    "/authorized_payments/9101": invoice_for(identifier.hex, 9111),
                    payment_path: approved,
                }
            ),
            200,
        )
        self.assertEqual(notify("9101"), 204)
        state = (
            "SELECT state FROM odonto.checkout_provider_inbox WHERE resource_id='9101';"
        )
        self.assertEqual(await_query(state, "applied"), "applied")
        paid_until = f"SELECT test_paid_until FROM odonto.subscriptions WHERE clinic_id='{clinic.clinic}';"
        before = postgres(paid_until)
        for reversal in (
            {"status": "refunded"},
            {"status": "charged_back"},
            {"transaction_amount_refunded": 20},
        ):
            with self.subTest(reversal=reversal):
                before_read = fixture_read_count(payment_path)
                self.assertEqual(fixture({payment_path: {**approved, **reversal}}), 200)
                self.assertEqual(notify("9101"), 204)
                await_fixture_read(payment_path, before_read)
                self.assertEqual(await_query(state, "review"), "review")
                self.assertEqual(
                    postgres(
                        "SELECT result FROM odonto.checkout_provider_inbox WHERE resource_id='9101';"
                    ),
                    "payment_reversal",
                )
        self.assertEqual(postgres(paid_until), before)
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_test_payments WHERE checkout_id='{identifier}';"
            ),
            "1",
        )


if __name__ == "__main__":
    main()
