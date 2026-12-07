"""Checkout, fiscal simulation and demonstration grants in a synthetic stack."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from time import monotonic, sleep
from unittest import TestCase
from uuid import uuid4

from contract_clinic import ClinicFixture
from contract_identity import mailbox
from http_support import Client
from stack_sql import postgres, postgres_transaction, wait_for_postgres
from whatsapp_support import set_whatsapp_local_hour


class ReleaseContract(TestCase):
    def test_V2_45_site_entitlement_follows_payment_and_preserves_draft_on_expiry(self):
        clinic = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        host = "clinica-cobertura.example.test"
        domain = f"/operations/clinics/{clinic.clinic}/site"
        public = f"/public/clinic-sites/{host}"
        site = "/clinic/site"
        publication = site + "/publication"
        checkout = "/clinic/billing/checkout"
        paid = f"SELECT test_site_paid_until FROM odonto.subscriptions WHERE clinic_id='{clinic.clinic}';"
        draft = {
            "name": "Clínica com adicional",
            "intro": "Atendimento de teste",
            "layout": "clareza",
        }
        self.assertEqual(
            operator.request(domain, "PUT", {"hostname": host, "verified": True})[0],
            200,
        )
        bad_sections = dict(draft, hiddenSections=["intro", "intro"])
        self.assertEqual(
            clinic.client.request(site + "/draft", "PUT", bad_sections)[0], 400
        )
        draft["hiddenSections"] = ["phone", "services"]
        self.assertEqual(clinic.client.request(site + "/draft", "PUT", draft)[0], 200)
        self.assertFalse(clinic.client.request(site)[1]["publicationAllowed"])
        status, problem = clinic.client.request(publication, "POST")
        self.assertEqual((status, problem["code"]), (409, "site_not_entitled"))
        self.assertEqual(Client().request(public)[0], 404)

        identifier = uuid4()
        self.assertEqual(
            clinic.client.request(
                "/clinic/billing/plan-upgrade",
                "POST",
                {"checkoutId": str(identifier), "offerVersion": 2},
            )[1]["code"],
            "plan_upgrade_unavailable",
        )
        payload = {
            "id": str(identifier),
            "plan": "solo",
            "offerVersion": 2,
            "payerEmail": "buyer@example.test",
            "addons": ["site"],
            "amountCents": 1,
        }
        status, problem = clinic.client.request(
            checkout, "POST", dict(payload, offerVersion=1)
        )
        self.assertEqual((status, problem["code"]), (409, "offer_changed"))
        status, problem = clinic.client.request(
            checkout, "POST", dict(payload, cardToken="fixture_token_approved")
        )
        self.assertEqual(
            (status, problem["code"]), (400, "checkout_card_form_unavailable")
        )
        self.assertNotIn(
            "cardPublicKey", clinic.client.request("/clinic/subscription")[1]
        )
        self.assertEqual(clinic.client.request(checkout)[0], 204)
        status, pending = clinic.client.request(checkout, "POST", payload)
        self.assertEqual(
            (
                status,
                pending["state"],
                pending["amountCents"],
                pending["siteMonthlyCents"],
            ),
            (200, "pending", 12800, 4900),
        )
        self.assertEqual(postgres(paid), "")
        self.assertEqual(
            clinic.client.request(checkout, "POST", dict(payload, addons=[]))[0], 409
        )
        self.assertEqual(
            clinic.client.request(checkout, "POST", payload), (200, pending)
        )
        self.assertEqual(Client().request(public)[0], 404)
        simulation = f"/operations/billing/checkouts/{identifier}/simulate"
        self.assertEqual(
            operator.request(simulation, "POST", {"state": "approved"})[0], 200
        )
        self.assertTrue(postgres(paid))
        history = clinic.client.request("/clinic/billing/history")[1]["entries"]
        self.assertEqual(len(history), 1)
        self.assertEqual(
            (
                history[0]["checkoutId"],
                history[0]["amountCents"],
                history[0]["siteMonthlyCents"],
            ),
            (str(identifier), 12800, 4900),
        )
        self.assertEqual(clinic.client.request(publication, "POST")[0], 200)
        self.assertEqual(
            Client().request(public)[1]["content"]["hiddenSections"],
            draft["hiddenSections"],
        )
        self.assertEqual(Client().request(public)[1]["content"]["name"], draft["name"])

        postgres(
            f"UPDATE odonto.subscriptions SET test_site_paid_until=(NOW() AT TIME ZONE 'America/Sao_Paulo')::date-8 WHERE clinic_id='{clinic.clinic}';"
        )
        self.assertEqual(Client().request(public)[0], 404)
        after_expiry = clinic.client.request(site)[1]
        self.assertIsNone(after_expiry["publishedAt"])
        self.assertEqual(after_expiry["draft"]["name"], draft["name"])
        self.assertEqual(
            clinic.client.request(site + "/rollback", "POST")[1]["code"],
            "site_not_entitled",
        )
        expired = postgres(paid)
        base = uuid4()
        self.assertEqual(
            clinic.client.request(
                checkout, "POST", dict(payload, id=str(base), addons=[])
            )[0],
            200,
        )
        self.assertEqual(
            operator.request(
                f"/operations/billing/checkouts/{base}/simulate",
                "POST",
                {"state": "approved"},
            )[0],
            200,
        )
        self.assertEqual(postgres(paid), expired)
        self.assertEqual(Client().request(public)[0], 404)
        renewal = uuid4()
        self.assertEqual(
            clinic.client.request(checkout, "POST", dict(payload, id=str(renewal)))[0],
            200,
        )
        self.assertEqual(
            operator.request(
                f"/operations/billing/checkouts/{renewal}/simulate",
                "POST",
                {"state": "approved"},
            )[0],
            200,
        )
        self.assertGreater(postgres(paid), expired)
        self.assertEqual(Client().request(public)[1]["content"]["name"], draft["name"])

    def test_V2_45_legacy_offer_retry_does_not_create_or_reprice_checkout(self):
        clinic = ClinicFixture()
        attempt = uuid4()
        postgres(f"""
            INSERT INTO odonto.checkout_attempts
                (id,clinic_id,offer_version,plan,amount_cents,payer_email,state,created_at)
            VALUES ('{attempt}','{clinic.clinic}',1,'solo',7900,'buyer@example.test','pending',now());
            """)
        route = "/clinic/billing/checkout"
        payload = {
            "id": str(attempt),
            "plan": "solo",
            "offerVersion": 1,
            "payerEmail": "buyer@example.test",
        }
        status, replay = clinic.client.request(route, "POST", payload)
        self.assertEqual(
            (status, replay["id"], replay["amountCents"]), (200, str(attempt), 7900)
        )
        self.assertNotIn("siteMonthlyCents", replay)
        status, conflict = clinic.client.request(
            route,
            "POST",
            dict(payload, id=str(uuid4()), offerVersion=2, addons=["site"]),
        )
        self.assertEqual((status, conflict["code"]), (409, "checkout_in_progress"))
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_attempts WHERE clinic_id='{clinic.clinic}';"
            ),
            "1",
        )

    def test_V2_39_billing_history_is_private_redacted_and_paginated(self):
        clinic, other = ClinicFixture(), ClinicFixture()
        reception, _, _ = clinic.actor_client("reception")
        route = "/clinic/billing/history"
        empty = {"page": 1, "hasMore": False, "entries": []}
        self.assertEqual(clinic.client.request(route), (200, empty))
        self.assertEqual(Client().request(route)[0], 401)
        self.assertEqual(reception.request(route)[0], 403)
        for page in (0, 10001):
            status, problem = clinic.client.request(f"{route}?page={page}")
            self.assertEqual(
                (status, problem["code"]), (400, "invalid_billing_history_page")
            )

        checkout = uuid4()
        postgres(f"""
            INSERT INTO odonto.checkout_attempts
                (id,clinic_id,offer_version,plan,amount_cents,payer_email,state,created_at)
            VALUES ('{checkout}','{clinic.clinic}',1,'solo',7900,'private@example.test','cancelled',now());
            INSERT INTO odonto.checkout_test_payments (reference,checkout_id,competence,approved_at)
            SELECT 'mp-test:private-' || month,'{checkout}',DATE '2024-01-01'+month*INTERVAL '1 month',
                   TIMESTAMPTZ '2024-01-03T12:00:00Z'+month*INTERVAL '1 month'
            FROM generate_series(0,20) month;
            UPDATE odonto.checkout_test_payments SET reference='simulated:private'
            WHERE checkout_id='{checkout}' AND competence=DATE '2025-09-01';
            """)
        status, first = clinic.client.request(f"{route}?clinicId={other.clinic}")
        self.assertEqual(status, 200)
        self.assertEqual(
            clinic.client.response_headers.get("Cache-Control"), "no-store"
        )
        self.assertEqual(
            (first["page"], first["hasMore"], len(first["entries"])), (1, True, 20)
        )
        self.assertEqual(
            first["entries"][0],
            {
                "checkoutId": str(checkout),
                "plan": "solo",
                "amountCents": 7900,
                "competence": "2025-09",
                "approvedAt": "2025-09-03T12:00:00Z",
                "source": "simulator",
            },
        )
        self.assertEqual(first["entries"][-1]["competence"], "2024-02")
        status, second = clinic.client.request(f"{route}?page=2")
        self.assertEqual(status, 200)
        self.assertEqual(
            (second["page"], second["hasMore"], len(second["entries"])), (2, False, 1)
        )
        self.assertEqual(second["entries"][0]["competence"], "2024-01")
        self.assertEqual(second["entries"][0]["source"], "mercado_pago_test")
        self.assertEqual(
            other.client.request(f"{route}?clinicId={clinic.clinic}"), (200, empty)
        )

    def test_NF_01_fiscal_profile_is_private_and_checkout_preserves_its_snapshot(self):
        clinic, other = ClinicFixture(), ClinicFixture()
        path = "/clinic/billing/profile"
        profile = {
            "legalName": "Consultório Sintético",
            "billingEmail": "Fiscal@clinic.example.test",
            "documentType": "cpf",
            "taxId": "529.982.247-25",
        }
        self.assertEqual(clinic.client.request(path), (204, None))
        status, saved = clinic.client.request(path, "PUT", profile)
        self.assertEqual(
            (status, saved["taxId"], saved["billingEmail"]),
            (200, "52998224725", "fiscal@clinic.example.test"),
        )
        self.assertEqual(clinic.client.request(path), (200, saved))
        self.assertEqual(other.client.request(path), (204, None))
        identifier = uuid4()
        self.assertEqual(
            clinic.client.request(
                "/clinic/billing/checkout",
                "POST",
                {
                    "id": str(identifier),
                    "plan": "solo",
                    "offerVersion": 2,
                    "payerEmail": "buyer@example.test",
                },
            )[0],
            200,
        )
        protected = f"SELECT protected_billing_profile FROM odonto.checkout_attempts WHERE id='{identifier}';"
        first = postgres(protected)
        self.assertTrue(first)
        self.assertNotIn(saved["taxId"], first)
        self.assertNotIn(saved["billingEmail"], first)
        self.assertEqual(
            clinic.client.request(
                path, "PUT", dict(profile, billingEmail="novo@clinic.example.test")
            )[0],
            200,
        )
        self.assertEqual(
            clinic.client.request(path)[1]["billingEmail"], "novo@clinic.example.test"
        )
        self.assertEqual(postgres(protected), first)

    def test_BIL_01_quotes_addons_without_charging_the_plan_or_reserving_resources(
        self,
    ):
        clinic = ClinicFixture()
        plan = {"plan": "solo", "offerVersion": 2}
        path = "/clinic/billing/quote"
        status, quote = clinic.client.request(
            path, "POST", dict(plan, addons=["site", "whatsapp_300"], amountCents=1)
        )
        self.assertEqual(status, 200, quote)
        self.assertEqual(
            (quote["planMonthlyCents"], quote["quotedMonthlyCents"]), (7900, 18700)
        )
        self.assertFalse(quote["canStartTestCheckout"])
        self.assertEqual(
            [item["code"] for item in quote["addons"]], ["site", "whatsapp_300"]
        )
        self.assertEqual(
            clinic.client.request(path, "POST", dict(plan, offerVersion=0))[1]["code"],
            "offer_changed",
        )
        status, invalid = clinic.client.request(
            "/clinic/billing/checkout",
            "POST",
            dict(
                plan,
                id=str(uuid4()),
                payerEmail="buyer@example.test",
                addons=["whatsapp_300"],
            ),
        )
        self.assertEqual(
            (status, invalid["code"]), (409, "checkout_addons_unavailable")
        )
        self.assertEqual(clinic.client.request("/clinic/billing/checkout"), (204, None))

    def test_V2_07_public_site_projects_only_the_verified_published_revision(self):
        clinic = ClinicFixture()
        other = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        reception, _, _ = clinic.actor_client("reception")
        host = "clinica-a.example.test"
        domain = f"/operations/clinics/{clinic.clinic}/site"
        public = f"/public/clinic-sites/{host}"
        draft = {
            "name": "Clínica teste",
            "intro": "Primeira apresentação",
            "layout": "clareza",
            "phone": "+5511900000000",
            "address": "Rua Exemplo",
            "services": "Serviços de teste",
        }
        self.assertEqual(reception.request("/clinic/site")[0], 403)
        self.assertEqual(clinic.client.request("/clinic/site")[0], 404)
        self.assertEqual(Client().request(public)[0], 404)
        self.assertEqual(
            clinic.client.request(domain, "PUT", {"hostname": host})[0], 403
        )
        self.assertEqual(
            operator.request(
                domain, "PUT", {"hostname": "unknown.example.test", "verified": True}
            )[0],
            409,
        )
        self.assertEqual(
            operator.request(
                domain, "PUT", {"hostname": "https://example.test", "verified": False}
            )[0],
            400,
        )
        self.assertEqual(
            operator.request(
                domain, "PUT", {"hostname": host.upper() + ".", "verified": False}
            )[0],
            200,
        )
        self.assertEqual(
            operator.request(
                f"/operations/clinics/{other.clinic}/site", "PUT", {"hostname": host}
            )[0],
            409,
        )
        self.assertEqual(
            clinic.client.request(
                "/clinic/site/draft", "PUT", dict(draft, layout="bad")
            )[0],
            400,
        )
        self.assertEqual(
            clinic.client.request("/clinic/site/draft", "PUT", dict(draft, phone="1"))[
                0
            ],
            400,
        )
        self.assertEqual(
            clinic.client.request("/clinic/site/draft", "PUT", draft)[0], 200
        )
        self.assertEqual(
            other.client.request("/clinic/site/draft", "PUT", draft)[0], 404
        )
        self.assertEqual(
            clinic.client.request("/clinic/site/publication", "POST")[0], 409
        )
        self.assertEqual(
            operator.request(domain, "PUT", {"hostname": host, "verified": True})[0],
            200,
        )
        self.assertEqual(
            clinic.client.request("/clinic/site/publication", "POST")[0], 200
        )
        self.assertEqual(
            Client().request(public), (200, {"hostname": host, "content": draft})
        )
        self.assertEqual(clinic.client.request("/clinic/site/rollback", "POST")[0], 409)
        revised = dict(draft, intro="Segunda apresentação")
        self.assertEqual(
            clinic.client.request("/clinic/site/draft", "PUT", revised)[0], 200
        )
        self.assertEqual(Client().request(public)[1]["content"], draft)
        self.assertEqual(
            clinic.client.request("/clinic/site/publication", "POST")[0], 200
        )
        self.assertEqual(Client().request(public)[1]["content"], revised)
        self.assertEqual(clinic.client.request("/clinic/site/rollback", "POST")[0], 200)
        self.assertEqual(Client().request(public)[1]["content"], draft)
        postgres(
            f"UPDATE odonto.subscriptions SET overdue_since=current_date-9 WHERE clinic_id='{clinic.clinic}';"
        )
        self.assertEqual(Client().request(public)[0], 404)
        self.assertEqual(
            clinic.client.request("/clinic/site/publication", "POST")[1]["code"],
            "subscription_suspended",
        )
        postgres(
            f"UPDATE odonto.subscriptions SET overdue_since=NULL WHERE clinic_id='{clinic.clinic}';"
        )
        self.assertEqual(Client().request(public)[1]["content"], draft)
        self.assertEqual(operator.request(domain, "DELETE")[0], 204)
        self.assertEqual(Client().request(public)[0], 404)

    def test_PUB_01_concurrent_hostname_claim_is_unique_across_clinics(self):
        first, second = ClinicFixture(), ClinicFixture()
        operator, _, _ = first.actor_client("operator")
        host = f"claimed-{uuid4().hex}.example.test"

        def claim(clinic):
            client = Client()
            client.session_token = operator.session_token
            return client.request(
                f"/operations/clinics/{clinic.clinic}/site",
                "PUT",
                {"hostname": host.upper() + ".", "verified": False},
            )

        with ThreadPoolExecutor(max_workers=2) as workers:
            results = sorted(
                workers.map(claim, (first, second)), key=lambda result: result[0]
            )
        self.assertEqual([status for status, _ in results], [200, 409])
        self.assertEqual(results[1][1]["code"], "hostname_in_use")
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.clinic_sites WHERE hostname='{host}';"
            ),
            "1",
        )
        self.assertEqual(Client().request(f"/public/clinic-sites/{host}")[0], 404)

    def test_V2_14_whatsapp_simulator_respects_opt_in_and_cancellation(self):
        clinic = ClinicFixture()
        other = ClinicFixture()
        set_whatsapp_local_hour(clinic.clinic, 12)
        operator, _, _ = clinic.actor_client("operator")
        sender = "+5511999992222"
        body = {"sender": sender, "enabled": True}
        config = f"/operations/clinics/{clinic.clinic}/whatsapp"
        self.assertEqual(clinic.client.request(config, "PUT", body)[0], 403)
        self.assertEqual(
            operator.request(config, "PUT", dict(body, sender="123"))[0], 400
        )
        self.assertEqual(operator.request(config, "PUT", body)[0], 204)
        self.assertEqual(
            operator.request(
                f"/operations/clinics/{other.clinic}/whatsapp", "PUT", body
            )[0],
            409,
        )
        postgres(
            f"UPDATE odonto.patients SET whatsapp=true WHERE id='{clinic.patient}';"
        )
        status, availability = clinic.availability()
        self.assertEqual(status, 200, availability)
        status, appointment = clinic.client.request(
            "/appointments",
            "POST",
            {
                "context": clinic.context(),
                "start": availability["slots"][0]["start"],
                "quoteKey": availability["quote"]["key"],
            },
        )
        self.assertEqual(status, 201, appointment)
        route = "/clinic/whatsapp/activity"
        deadline = monotonic() + 8
        while monotonic() < deadline:
            activity = {
                entry["kind"]: entry["state"]
                for entry in clinic.client.request(route)[1]
            }
            if activity.get("receipt") == "simulated":
                break
            sleep(0.2)
        self.assertEqual(activity, {"receipt": "simulated", "reminder": "pending"})
        self.assertEqual(other.client.request(route), (200, []))
        self.assertEqual(
            clinic.client.request(
                f"/appointments/{appointment['id']}/status",
                "POST",
                {
                    "action": "cancel",
                    "reason": "Cancelamento sintético",
                },
            )[0],
            200,
        )
        changes = {
            entry["kind"]: entry["state"] for entry in clinic.client.request(route)[1]
        }
        self.assertEqual(changes["reminder"], "superseded")
        self.assertIn(changes["cancellation"], {"pending", "simulated"})

    def test_V2_55_preferences_skip_new_work_and_cancel_disabled_pending_work(self):
        clinic = ClinicFixture()
        set_whatsapp_local_hour(clinic.clinic, 12)
        operator, _, _ = clinic.actor_client("operator")
        self.assertEqual(
            operator.request(
                f"/operations/clinics/{clinic.clinic}/whatsapp",
                "PUT",
                {"sender": "+5511999992228", "enabled": True},
            )[0],
            204,
        )
        postgres(
            f"UPDATE odonto.patients SET whatsapp=true WHERE id='{clinic.patient}';"
        )
        path = "/clinic/whatsapp/preferences"
        self.assertEqual(
            clinic.client.request(path, "PUT", {"disabledKinds": ["receipt"]})[0], 200
        )
        status, availability = clinic.availability()
        self.assertEqual(status, 200)
        status, appointment = clinic.client.request(
            "/appointments",
            "POST",
            {
                "context": clinic.context(),
                "start": availability["slots"][0]["start"],
                "quoteKey": availability["quote"]["key"],
            },
        )
        self.assertEqual(status, 201, appointment)
        jobs = f"FROM odonto.whatsapp_jobs WHERE appointment_id='{appointment['id']}'"
        self.assertEqual(
            postgres("SELECT kind || ':' || state " + jobs), "reminder:pending"
        )
        self.assertEqual(
            clinic.client.request(path, "PUT", {"disabledKinds": ["reminder"]})[0], 200
        )
        self.assertEqual(
            postgres("SELECT kind || ':' || state " + jobs), "reminder:superseded"
        )
        self.assertEqual(
            clinic.client.request(path, "PUT", {"disabledKinds": []})[0], 200
        )
        self.assertEqual(
            postgres("SELECT kind || ':' || state " + jobs), "reminder:superseded"
        )

    def test_WAP_06_delivery_waits_for_local_opening_and_moving_supersedes_pending_jobs(
        self,
    ):
        clinic = ClinicFixture()
        set_whatsapp_local_hour(clinic.clinic, 2)
        operator, _, _ = clinic.actor_client("operator")
        self.assertEqual(
            operator.request(
                f"/operations/clinics/{clinic.clinic}/whatsapp",
                "PUT",
                {"sender": "+5511999992223", "enabled": True},
            )[0],
            204,
        )
        postgres(
            f"UPDATE odonto.patients SET whatsapp=true WHERE id='{clinic.patient}';"
        )
        status, availability = clinic.availability()
        self.assertEqual(status, 200, availability)
        booking = {
            "context": clinic.context(),
            "start": availability["slots"][0]["start"],
            "quoteKey": availability["quote"]["key"],
        }
        status, appointment = clinic.client.request("/appointments", "POST", booking)
        self.assertEqual(status, 201, appointment)
        appointment_id = appointment["id"]
        receipt = f"""
            SELECT j.state || ':' || to_char(j.run_at AT TIME ZONE c.time_zone,'HH24:MI')
            FROM odonto.whatsapp_jobs j JOIN odonto.clinics c ON c.id=j.clinic_id
            WHERE appointment_id='{appointment_id}' AND kind='receipt' AND run_at>now();
            """
        self.assertEqual(postgres(receipt), "pending:08:00")
        postgres(f"""
            UPDATE odonto.whatsapp_jobs SET run_at=now()
            WHERE appointment_id='{appointment_id}' AND kind='receipt';
            """)
        deadline = monotonic() + 8
        while not (rescheduled_receipt := postgres(receipt)) and monotonic() < deadline:
            sleep(0.2)
        self.assertEqual(rescheduled_receipt, "pending:08:00")

        new_slot = availability["slots"][1]["start"]
        status, moved = clinic.client.request(
            f"/appointments/{appointment_id}", "PUT", dict(booking, start=new_slot)
        )
        self.assertEqual(status, 200, moved)
        jobs = postgres(f"""
            SELECT kind || ':' || state || ':' || (invalidated_at IS NOT NULL)::text
            FROM odonto.whatsapp_jobs WHERE appointment_id='{appointment_id}' ORDER BY id;
            """).splitlines()
        self.assertEqual(
            jobs,
            [
                "receipt:superseded:true",
                "reminder:superseded:true",
                "reschedule:pending:false",
                "reminder:pending:false",
            ],
        )
        self.assertEqual(
            postgres(f"""
            SELECT count(*) FROM odonto.whatsapp_jobs j
            JOIN odonto.appointments a ON a.clinic_id=j.clinic_id AND a.id=j.appointment_id
            WHERE appointment_id='{appointment_id}' AND state='pending' AND j.starts_at=a.starts_at;
            """),
            "2",
        )

    def test_V2_03_checkout_is_idempotent_and_fiscal_simulation_is_sent_once(self):
        clinic = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        offers = Client().request("/clinic/billing/offers")[1]
        self.assertEqual(offers["version"], 2)
        payload = {
            "id": str(uuid4()),
            "plan": "solo",
            "offerVersion": 2,
            "payerEmail": "buyer@example.test",
        }
        route = "/clinic/billing/checkout"
        self.assertEqual(clinic.client.request(route), (204, None))
        self.assertEqual(
            clinic.client.request(
                route, "POST", dict(payload, id="00000000-0000-0000-0000-000000000000")
            )[1]["code"],
            "invalid_checkout_id",
        )
        self.assertEqual(
            clinic.client.request(route, "POST", dict(payload, offerVersion=1))[0], 409
        )
        with ThreadPoolExecutor(max_workers=2) as workers:
            aliases = [clinic.client.copy_session(), clinic.client.copy_session()]
            for alias in aliases:
                alias.session_token = clinic.client.session_token
            results = list(
                workers.map(lambda c: c.request(route, "POST", payload), aliases)
            )
        self.assertEqual(results[0], results[1])
        status, pending = results[0]
        self.assertEqual(status, 200, pending)
        self.assertEqual((pending["state"], pending["amountCents"]), ("pending", 7900))
        self.assertEqual(
            clinic.client.request(
                f"/clinic/billing/checkouts/{pending['id']}/cancel", "POST"
            )[0],
            404,
        )
        self.assertEqual(
            clinic.client.request(route, "POST", dict(payload, plan="clinic"))[0], 409
        )
        other = ClinicFixture()
        self.assertEqual(other.client.request(route), (204, None))
        self.assertEqual(other.client.request(route, "POST", payload)[0], 409)
        simulation = f"/operations/billing/checkouts/{pending['id']}/simulate"
        self.assertEqual(
            clinic.client.request(simulation, "POST", {"state": "approved"})[0], 403
        )
        self.assertEqual(operator.request(simulation, "POST", {"state": "bad"})[0], 400)
        self.assertEqual(
            operator.request(
                f"/operations/billing/checkouts/{uuid4()}/simulate",
                "POST",
                {"state": "approved"},
            )[0],
            404,
        )
        self.assertEqual(
            operator.request(simulation, "POST", {"state": "pending"})[1]["state"],
            "pending",
        )
        for _ in range(2):
            status, result = operator.request(simulation, "POST", {"state": "approved"})
            self.assertEqual(status, 200, result)
            self.assertEqual(result["state"], "approved")
        self.assertEqual(
            clinic.client.request("/clinic/subscription")[1]["plan"]["code"], "solo"
        )
        deadline = monotonic() + 8
        found = []
        while not found and monotonic() < deadline:
            listing = mailbox("search?query=to:billing-test@example.test")
            found = [
                message
                for record in listing.get("messages", [])
                if (message := mailbox(f"message/{record['ID']}"))["Text"].find(
                    pending["id"]
                )
                >= 0
            ]
            if not found:
                sleep(0.2)
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0]["Subject"], "[SIMULAÇÃO] Nota fiscal de teste")
        self.assertIn("Sem valor fiscal", found[0]["Text"])
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_test_payments WHERE checkout_id='{pending['id']}';"
            ),
            "1",
        )

    def test_V2_03_interrupted_checkout_read_does_not_leak_database_details(self):
        clinic = ClinicFixture()
        lock_name = f"checkout-read-{uuid4()}"
        read_query = """wait_event_type='Lock' AND
            query LIKE '%FROM odonto.checkout_attempts a%ORDER BY a.created_at DESC,a.id DESC LIMIT 1%'"""
        with (
            ThreadPoolExecutor(max_workers=1) as pool,
            postgres_transaction() as execute,
        ):
            execute(
                f"SET application_name = '{lock_name}'; "
                "LOCK TABLE odonto.checkout_attempts IN ACCESS EXCLUSIVE MODE;"
            )
            wait_for_postgres(
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity "
                f"WHERE application_name = '{lock_name}' AND state='idle in transaction');",
                "The test transaction did not lock checkout attempts",
            )
            pending = pool.submit(clinic.client.request, "/clinic/billing/checkout")
            wait_for_postgres(
                f"SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE {read_query});",
                "The checkout read did not reach the database",
            )
            self.assertEqual(
                postgres(
                    f"SELECT pg_cancel_backend(pid) FROM pg_stat_activity WHERE {read_query};"
                ),
                "t",
            )
            status, problem = pending.result(timeout=8)
        self.assertEqual(status, 500)
        self.assertNotIn("checkout_attempts", str(problem))
        self.assertNotIn("57014", str(problem))
        self.assertEqual(clinic.client.request("/clinic/billing/checkout"), (204, None))

    def test_V2_04_simulation_returns_not_found_if_attempt_is_removed_while_waiting(
        self,
    ):
        clinic = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        identifier = uuid4()
        status, attempt = clinic.client.request(
            "/clinic/billing/checkout",
            "POST",
            {
                "id": str(identifier),
                "plan": "solo",
                "offerVersion": 2,
                "payerEmail": "buyer@example.test",
            },
        )
        self.assertEqual((status, attempt["state"]), (200, "pending"))
        with (
            ThreadPoolExecutor(max_workers=1) as pool,
            postgres_transaction() as execute,
        ):
            lock_name = f"checkout-removal-{identifier}"
            execute(
                f"SET application_name = '{lock_name}'; "
                f"SELECT clinic_id FROM odonto.subscriptions WHERE clinic_id='{clinic.clinic}' FOR UPDATE;"
            )
            wait_for_postgres(
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity "
                f"WHERE application_name = '{lock_name}' AND state='idle in transaction');",
                "The test transaction did not lock the subscription",
            )
            pending = pool.submit(
                operator.request,
                f"/operations/billing/checkouts/{identifier}/simulate",
                "POST",
                {"state": "approved"},
            )
            wait_for_postgres(
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' "
                "AND query LIKE '%WHERE s.clinic_id%FOR UPDATE OF s%');",
                "The simulation did not reach the subscription lock",
            )
            execute(
                f"DELETE FROM odonto.checkout_attempts WHERE id='{identifier}'; COMMIT;"
            )
            status, problem = pending.result(timeout=8)
        self.assertEqual((status, problem["code"]), (404, "not_found"))
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_test_payments WHERE checkout_id='{identifier}';"
            ),
            "0",
        )
        self.assertEqual(
            clinic.client.request("/clinic/subscription")[1]["plan"]["code"], "clinic"
        )

    def test_V2_04_rejected_payment_does_not_activate_or_emit(self):
        clinic = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        identifier = str(uuid4())
        self.assertEqual(
            clinic.client.request(
                "/clinic/billing/checkout",
                "POST",
                {
                    "id": identifier,
                    "plan": "solo",
                    "payerEmail": "buyer@example.test",
                    "offerVersion": 2,
                },
            )[0],
            200,
        )
        path = f"/operations/billing/checkouts/{identifier}/simulate"
        self.assertEqual(
            operator.request(path, "POST", {"state": "rejected"})[1]["state"],
            "rejected",
        )
        self.assertEqual(
            operator.request(path, "POST", {"state": "approved"})[1]["state"],
            "rejected",
        )
        self.assertEqual(
            clinic.client.request("/clinic/subscription")[1]["plan"]["code"], "clinic"
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_test_payments WHERE checkout_id='{identifier}';"
            ),
            "0",
        )

    def test_V2_05_demo_writes_stop_on_expiry_or_revocation(self):
        clinic = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        target = "10000000-0000-4000-8000-000000000002"
        path = f"/operations/clinics/{target}/demonstration"
        grant = {"plan": "clinic", "reason": "Apresentação sintética"}
        self.assertEqual(clinic.client.request(path, "PUT", grant)[0], 403)
        self.assertEqual(operator.request(path, "DELETE")[0], 404)
        self.assertEqual(
            operator.request(
                f"/operations/clinics/{clinic.clinic}/demonstration", "PUT", grant
            )[0],
            404,
        )
        self.assertEqual(operator.request(path, "PUT", dict(grant, reason=""))[0], 400)
        viewer, _, _ = clinic.actor_client("reception", clinic_id=target)
        demo_admin, _, _ = clinic.actor_client("admin", clinic_id=target)
        attempt_id = str(uuid4())
        try:
            status, _ = demo_admin.request(
                "/clinic/billing/checkout",
                "POST",
                {
                    "id": attempt_id,
                    "plan": "clinic",
                    "offerVersion": 2,
                    "payerEmail": "buyer@example.test",
                },
            )
            self.assertEqual(status, 200)
            self.assertEqual(operator.request(path, "PUT", grant)[0], 404)
            postgres(f"DELETE FROM odonto.checkout_attempts WHERE id='{attempt_id}';")
            for reason in ("expirada", "revogada"):
                self.assertEqual(operator.request(path, "PUT", grant)[0], 200)
                admin_subscription = demo_admin.request("/clinic/subscription")[1]
                self.assertEqual(admin_subscription["plan"]["code"], "clinic")
                self.assertNotIn("checkoutAvailable", admin_subscription)
                status, quote = demo_admin.request(
                    "/clinic/billing/quote",
                    "POST",
                    {
                        "plan": "clinic",
                        "offerVersion": 2,
                        "addons": [],
                    },
                )
                self.assertEqual((status, quote["canStartTestCheckout"]), (200, False))
                status, problem = demo_admin.request(
                    "/clinic/billing/checkout",
                    "POST",
                    {
                        "id": str(uuid4()),
                        "plan": "clinic",
                        "offerVersion": 2,
                        "payerEmail": "example@example.test",
                    },
                )
                self.assertEqual(
                    (status, problem["code"]), (409, "demonstration_billing_disabled")
                )
                state = viewer.request("/dashboard/summary")[1]["billing"]
                self.assertEqual(state["code"], "demonstration")
                self.assertTrue(state["canOperate"])
                self.assertIn("demonstrationExpiresAt", state)
                billing_path = f"/operations/clinics/{target}/subscription"
                billing = {
                    "eventId": str(uuid4()),
                    "sequence": 400,
                    "plan": "solo",
                    "overdueSince": (date.today() - timedelta(days=9)).isoformat(),
                }
                self.assertEqual(operator.request(billing_path, "PUT", billing)[0], 409)
                if reason == "expirada":
                    postgres(f"""UPDATE odonto.demonstration_grants
                        SET starts_at=now()-interval '2 hours', expires_at=now()-interval '1 hour'
                        WHERE clinic_id='{target}';""")
                else:
                    self.assertEqual(operator.request(path, "DELETE")[0], 204)
                    self.assertEqual(operator.request(path, "DELETE")[0], 204)
                self.assertFalse(
                    viewer.request("/dashboard/summary")[1]["billing"]["canOperate"]
                )
                status, problem = viewer.request(
                    "/appointments",
                    "POST",
                    {"context": clinic.context(), "start": "2027-01-01T12:00:00Z"},
                )
                self.assertEqual(
                    (status, problem["code"]), (409, "subscription_suspended")
                )
            postgres(f"""
                INSERT INTO odonto.checkout_attempts (id, clinic_id, offer_version, plan, amount_cents, payer_email, state, created_at)
                VALUES ('{attempt_id}','{target}',1,'solo',7900,'buyer@example.test','pending',now());
                DELETE FROM odonto.demonstration_grants WHERE clinic_id='{target}';
                """)
            self.assertEqual(
                demo_admin.request("/clinic/subscription")[1]["plan"]["code"], "solo"
            )
            simulated = f"/operations/billing/checkouts/{attempt_id}/simulate"
            status, problem = operator.request(simulated, "POST", {"state": "approved"})
            self.assertEqual(
                (status, problem["code"]), (409, "demonstration_billing_disabled")
            )
            self.assertEqual(
                postgres(
                    f"SELECT count(*) FROM odonto.checkout_test_payments WHERE checkout_id='{attempt_id}';"
                ),
                "0",
            )
        finally:
            postgres(f"""DELETE FROM odonto.checkout_attempts WHERE id='{attempt_id}';
                DELETE FROM odonto.demonstration_grants WHERE clinic_id='{target}';
                UPDATE odonto.subscriptions SET is_demonstration=false WHERE clinic_id='{target}';""")

    def test_V2_05_access_coupon_runs_for_30_days_once_and_blocks_writes_at_expiry(
        self,
    ):
        target = "10000000-0000-4000-8000-000000000002"
        fixture = ClinicFixture()
        operator, _, _ = fixture.actor_client("operator")
        admin, _, _ = fixture.actor_client("admin", clinic_id=target)
        path = f"/operations/clinics/{target}/demonstration"
        grant = {"plan": "clinic", "reason": "Cortesia", "couponCode": "cortesia30"}
        try:
            self.assertEqual(
                operator.request(path, "PUT", dict(grant, couponCode="invalid"))[0], 400
            )
            self.assertEqual(operator.request(path, "PUT", grant)[0], 200)
            self.assertEqual(operator.request(path, "PUT", grant)[0], 409)
            self.assertEqual(
                postgres(
                    f"SELECT extract(epoch FROM expires_at-starts_at)::bigint FROM odonto.demonstration_grants WHERE clinic_id='{target}';"
                ),
                str(30 * 86400),
            )
            state = admin.request("/clinic/subscription")[1]["state"]
            self.assertTrue(state["canOperate"])
            self.assertFalse(state["showNotice"])
            self.assertEqual(state["accessCoupon"], "CORTESIA30")
            host = "domain-coupon.example.test"
            binding = f"/operations/clinics/{target}/site"
            request = "/clinic/site/domain-request"
            self.assertEqual(
                admin.request(request, "PUT", {"hostname": host, "mode": "connect"})[0],
                200,
            )
            status, rejected = operator.request(
                binding, "PUT", {"hostname": host, "verified": True}
            )
            self.assertEqual(
                (status, rejected["code"]), (409, "domain_ownership_pending")
            )
            postgres(
                f"UPDATE odonto.domain_onboarding SET ownership_at=now() WHERE clinic_id='{target}';"
            )
            status, rejected = operator.request(
                binding, "PUT", {"hostname": host, "verified": True}
            )
            self.assertEqual(
                (status, rejected["code"]), (409, "billing_upgrade_required")
            )
            quote_path = "/clinic/site/quotes"
            offer_status, offer = operator.request(
                f"/operations/clinics/{target}/site/quotes",
                "POST",
                {
                    "id": str(uuid4()),
                    "hostname": host,
                    "operation": "registration",
                    "registrar": "Registrador sintético",
                    "periodMonths": 12,
                    "amountCents": 4200,
                },
            )
            self.assertEqual(offer_status, 200, offer)
            self.assertEqual(admin.request(quote_path)[1][0]["amountCents"], 4200)
            status, rejected = admin.request(
                quote_path + "/" + offer["id"] + "/accept",
                "POST",
                {"version": offer["version"]},
            )
            self.assertEqual(
                (status, rejected["code"]), (409, "billing_upgrade_required")
            )
            self.assertEqual(admin.request(quote_path)[1][0]["state"], "offered")
            self.assertEqual(
                admin.request(
                    "/clinic/site/draft",
                    "PUT",
                    {
                        "name": "Clínica com cortesia",
                        "intro": "Atendimento de teste",
                        "layout": "clareza",
                    },
                )[0],
                200,
            )
            self.assertEqual(admin.request("/clinic/site/publication", "POST")[0], 409)
            self.assertEqual(Client().request(f"/public/clinic-sites/{host}")[0], 404)
            postgres(f"""UPDATE odonto.demonstration_grants SET starts_at=now()-interval '30 days', expires_at=now()
                WHERE clinic_id='{target}';""")
            state = admin.request("/clinic/subscription")[1]["state"]
            self.assertFalse(state["canOperate"])
            self.assertEqual(state["code"], "suspended")
            self.assertEqual(Client().request(f"/public/clinic-sites/{host}")[0], 404)
            self.assertEqual(
                admin.request(
                    "/clinic/whatsapp/preferences", "PUT", {"disabledKinds": []}
                )[0],
                409,
            )
        finally:
            postgres(f"""DELETE FROM odonto.clinic_sites WHERE clinic_id='{target}' AND (hostname='domain-coupon.example.test' OR hostname IS NULL);
                DELETE FROM odonto.domain_onboarding WHERE clinic_id='{target}' AND hostname='domain-coupon.example.test';
                DELETE FROM odonto.domain_quotes WHERE clinic_id='{target}' AND hostname='domain-coupon.example.test';
                DELETE FROM odonto.demonstration_grants WHERE clinic_id='{target}';
                UPDATE odonto.subscriptions SET is_demonstration=false WHERE clinic_id='{target}';""")
