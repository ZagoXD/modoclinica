"""Real HTTP with a synthetic Twilio sender, callbacks and destination."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
import json
import os
from unittest import TestCase, main
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

from contract_clinic import ClinicFixture
from contract_mp_provider import await_query
from http_support import BASE
from stack_sql import postgres
from twilio_fixture import ACCOUNT, INBOUND, STATUS, callback_request
from whatsapp_support import set_whatsapp_local_hour


DEMO = "10000000-0000-4000-8000-000000000002"
SENDER = "+12025550101"
RECIPIENT = "+12025550102"


def callback(path, fields, **options):
    request = callback_request(BASE.removesuffix("/api/v1"), path, fields, **options)
    try:
        with urlopen(request, timeout=5) as response:
            return response.status
    except HTTPError as error:
        with error:
            return error.code


def fixture(path, options=None):
    url = os.environ["MODO_TEST_PROVIDER_URL"] + "/fixtures/" + path
    request = Request(
        url, data=None if options is None else json.dumps(options).encode()
    )
    with urlopen(request, timeout=5) as response:
        return json.load(response)


def sent_messages():
    return fixture("messages")


class TwilioContract(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.demo = ClinicFixture(DEMO)
        set_whatsapp_local_hour(cls.demo.clinic, 12)

    def book(self):
        status, availability = self.demo.availability()
        self.assertEqual(status, 200, availability)
        status, appointment = self.demo.client.request(
            "/appointments",
            "POST",
            {
                "context": self.demo.context(),
                "start": availability["slots"][0]["start"],
                "quoteKey": availability["quote"]["key"],
            },
        )
        self.assertEqual(status, 201, appointment)
        return appointment["id"]

    def test_V2_56_production_quote_uses_current_stock_and_price(self):
        operator, _, _ = self.demo.actor_client("operator")
        grant = f"/operations/clinics/{DEMO}/demonstration"
        self.assertEqual(
            operator.request(
                grant, "PUT", {"plan": "clinic", "reason": "Cotação sintética"}
            )[0],
            200,
        )
        try:
            path = "/clinic/whatsapp/production-lines/quote?area="
            self.assertEqual(self.demo.client.request(path.split("?")[0])[0], 400)
            for area in ("", "1", "01", "AB"):
                self.assertEqual(self.demo.client.request(path + area)[0], 400)
            self.assertEqual(self.demo.client.request(path + "18")[0], 409)
            self.assertEqual(self.demo.client.request(path + "19")[0], 503)
            self.assertEqual(self.demo.client.request(path + "20")[0], 503)
            self.assertEqual(
                self.demo.client.request(path + "16"),
                (200, {"number": "+551640002001", "monthly": 4.25, "currency": "USD"}),
            )
            for pricing in ([], ["not-a-price"]):
                fixture("local-price", pricing)
                self.assertEqual(self.demo.client.request(path + "16")[0], 503)
            self.assertEqual(operator.request(grant, "DELETE")[0], 204)
            self.assertEqual(self.demo.client.request(path + "16")[0], 409)
        finally:
            fixture("local-price", ["4.25"])
            self.assertEqual(operator.request(grant, "DELETE")[0], 204)

    def test_BIL_01_subscription_hides_checkout_when_disabled(self):
        clinic = ClinicFixture()
        status, subscription = clinic.client.request("/clinic/subscription")
        self.assertEqual(status, 200, subscription)
        self.assertEqual(subscription["plan"]["code"], "clinic")
        self.assertNotIn("checkoutAvailable", subscription)
        self.assertEqual(clinic.client.request("/clinic/billing/checkout")[0], 404)

    def test_WAP_00_demo_admin_can_toggle_only_the_provisioned_sender(self):
        demo = self.demo
        operator, _, _ = demo.actor_client("operator")
        reception, _, _ = demo.actor_client("reception")
        outsider = ClinicFixture().client
        grant = f"/operations/clinics/{DEMO}/demonstration"
        channel = "/clinic/whatsapp/demo-channel"
        self.assertEqual(demo.client.request(channel)[0], 404)
        self.assertEqual(outsider.request(channel)[0], 404)
        self.assertEqual(outsider.request(channel, "PUT", {"enabled": True})[0], 404)
        self.assertEqual(outsider.request(channel, "DELETE")[0], 404)
        self.assertEqual(
            operator.request(grant, "PUT", {"plan": "clinic", "reason": "Painel demo"})[
                0
            ],
            200,
        )
        try:
            self.assertEqual(reception.request(channel)[0], 403)
            self.assertEqual(reception.request(channel, "DELETE")[0], 403)
            self.assertEqual(
                reception.request(channel, "PUT", {"enabled": True})[0], 403
            )
            self.assertEqual(
                demo.client.request(channel),
                (200, {"sender": None, "enabled": False, "linked": False}),
            )
            self.assertEqual(
                demo.client.request(channel, "PUT", {"enabled": False})[1]["linked"],
                False,
            )
            self.assertEqual(demo.client.request(channel, "PUT", {})[0], 400)
            self.assertEqual(
                demo.client.request(channel, "PUT", {"enabled": True})[0], 400
            )
            self.assertEqual(
                demo.client.request(
                    channel, "PUT", {"enabled": True, "sender": RECIPIENT}
                )[0],
                400,
            )
            self.assertIsNone(demo.client.request(channel)[1]["sender"])
            postgres(
                f"UPDATE odonto.demonstration_grants SET coupon_code='CORTESIA30' WHERE clinic_id='{DEMO}';"
            )
            status, block = demo.client.request(
                channel, "PUT", {"enabled": True, "sender": SENDER}
            )
            self.assertEqual((status, block["code"]), (409, "billing_upgrade_required"))
            self.assertFalse(demo.client.request(channel)[1]["linked"])
            postgres(
                f"UPDATE odonto.demonstration_grants SET coupon_code=NULL WHERE clinic_id='{DEMO}';"
            )
            self.assertEqual(
                demo.client.request(
                    channel, "PUT", {"enabled": True, "sender": SENDER}
                ),
                (200, {"sender": SENDER, "enabled": True, "linked": True}),
            )
            self.assertEqual(
                demo.client.request(channel),
                (200, {"sender": SENDER, "enabled": True, "linked": True}),
            )
            self.assertEqual(
                demo.client.request(channel, "PUT", {"enabled": False}),
                (200, {"sender": SENDER, "enabled": False, "linked": True}),
            )
            self.assertEqual(
                demo.client.request(channel),
                (200, {"sender": SENDER, "enabled": False, "linked": True}),
            )
            appointment = self.book()
            postgres(f"""
                INSERT INTO odonto.whatsapp_jobs (clinic_id,appointment_id,kind,starts_at,run_at,state)
                SELECT clinic_id,id,j.kind,starts_at,now()+interval '1 day',j.state
                FROM odonto.appointments CROSS JOIN (VALUES ('receipt','pending'),('reminder','sending')) j(kind,state)
                WHERE id='{appointment}';
                """)
            self.assertEqual(demo.client.request(channel, "DELETE")[0], 204)
            self.assertEqual(demo.client.request(channel, "DELETE")[0], 204)
            self.assertEqual(demo.client.request(channel)[1]["linked"], False)
            self.assertIsNone(demo.client.request(channel)[1]["sender"])
            self.assertEqual(
                postgres(f"""
                SELECT string_agg(kind || ':' || state || ':' || (invalidated_at IS NOT NULL)::text, ',' ORDER BY kind)
                FROM odonto.whatsapp_jobs WHERE appointment_id='{appointment}';
                """),
                "receipt:superseded:true,reminder:sending:true",
            )
            postgres(
                f"DELETE FROM odonto.whatsapp_jobs WHERE appointment_id='{appointment}';"
            )
            self.assertEqual(
                postgres(
                    f"SELECT count(*) FROM odonto.whatsapp_channels WHERE clinic_id='{DEMO}';"
                ),
                "0",
            )
            self.assertEqual(
                demo.client.request(
                    channel, "PUT", {"enabled": True, "sender": SENDER}
                )[1]["linked"],
                True,
            )
            self.assertEqual(demo.client.request(channel, "DELETE")[0], 204)
        finally:
            self.assertEqual(operator.request(grant, "DELETE")[0], 204)
        self.assertEqual(demo.client.request(channel)[0], 404)
        self.assertEqual(demo.client.request(channel, "PUT", {"enabled": True})[0], 404)
        self.assertEqual(demo.client.request(channel, "DELETE")[0], 404)

    def test_WAP_01_demo_admin_can_detach_and_rebind_the_reserved_hostname(self):
        demo = self.demo
        operator, _, _ = demo.actor_client("operator")
        reception, _, _ = demo.actor_client("reception")
        outsider = ClinicFixture().client
        grant = f"/operations/clinics/{DEMO}/demonstration"
        domain = "/clinic/site/demo-domain"
        host = {"hostname": "demo-site.example.test"}
        public = f"/public/clinic-sites/{host['hostname']}"
        self.assertEqual(demo.client.request(domain, "PUT", host)[0], 404)
        self.assertEqual(demo.client.request(domain, "DELETE")[0], 404)
        self.assertEqual(outsider.request(domain, "PUT", host)[0], 404)
        self.assertEqual(outsider.request(domain, "DELETE")[0], 404)
        self.assertEqual(
            operator.request(grant, "PUT", {"plan": "clinic", "reason": "Site demo"})[
                0
            ],
            200,
        )
        try:
            self.assertEqual(reception.request(domain, "PUT", host)[0], 403)
            self.assertEqual(reception.request(domain, "DELETE")[0], 403)
            self.assertEqual(
                demo.client.request(domain, "PUT", {"hostname": "other.example.test"})[
                    0
                ],
                400,
            )
            self.assertEqual(
                demo.client.request(domain, "PUT", host)[1]["verified"], True
            )
            draft = {
                "name": "Clínica fictícia",
                "intro": "Rascunho",
                "layout": "essencial",
            }
            self.assertEqual(
                demo.client.request("/clinic/site/draft", "PUT", draft)[0], 200
            )
            self.assertEqual(
                demo.client.request("/clinic/site/publication", "POST")[0], 200
            )
            self.assertEqual(demo.client.request(public)[0], 200)
            self.assertEqual(demo.client.request(domain, "DELETE")[0], 204)
            self.assertEqual(demo.client.request(domain, "DELETE")[0], 204)
            self.assertEqual(demo.client.request(public)[0], 404)
            removed = demo.client.request("/clinic/site")[1]
            self.assertIsNone(removed["hostname"])
            self.assertFalse(removed["verified"])
            self.assertEqual(removed["draft"]["name"], draft["name"])
            self.assertEqual(
                demo.client.request(domain, "PUT", host)[1]["verified"], True
            )
            self.assertEqual(demo.client.request(public)[0], 404)
            self.assertEqual(demo.client.request(domain, "DELETE")[0], 204)
        finally:
            self.assertEqual(operator.request(grant, "DELETE")[0], 204)

    def test_WAP_08_routes_unmatched_inbound_to_the_tenant_inbox_and_resolves_once(
        self,
    ):
        demo = self.demo
        operator, _, _ = demo.actor_client("operator")
        reception, _, _ = demo.actor_client("reception")
        dentist, _, _ = demo.actor_client("dentist", demo.dentist)
        outsider = ClinicFixture().client
        grant = f"/operations/clinics/{DEMO}/demonstration"
        config = f"/operations/clinics/{DEMO}/whatsapp"
        inbox = "/clinic/whatsapp/inbox"
        self.assertEqual(
            operator.request(
                grant, "PUT", {"plan": "clinic", "reason": "Caixa humana sintética"}
            )[0],
            200,
        )
        self.assertEqual(operator.request(config, "PUT", {"enabled": True})[0], 204)

        message_sid = "SM" + "e" * 32
        review_sid = "SM" + "f" * 32
        fields = {
            "AccountSid": ACCOUNT,
            "From": "whatsapp:" + RECIPIENT,
            "To": "whatsapp:" + SENDER,
            "MessageSid": message_sid,
            "Body": "Solicitação sintética de remarcação.",
        }
        self.assertEqual(callback(INBOUND, fields, token="different-token"), 403)
        self.assertEqual(reception.request(inbox), (200, []))
        self.assertEqual(callback(INBOUND, fields), 200)
        self.assertEqual(
            callback(INBOUND, dict(fields, Body="Duplicata que deve ser ignorada")), 200
        )
        self.assertEqual(
            callback(
                INBOUND,
                dict(
                    fields,
                    MessageSid=review_sid,
                    Body="",
                    ButtonPayload="confirmar_horario",
                    OriginalRepliedMessageSid="SM" + "9" * 32,
                ),
            ),
            200,
        )
        self.assertEqual(
            callback(INBOUND, dict(fields, MessageSid="SM" + "4" * 32, Body=" ")), 200
        )
        self.assertEqual(
            callback(INBOUND, dict(fields, MessageSid="SM" + "5" * 32, Body="SAIR")),
            200,
        )

        status, rows = reception.request(inbox)
        self.assertEqual(status, 200, rows)
        self.assertEqual(
            [item["kind"] for item in rows], ["message", "confirmation_review"]
        )
        self.assertEqual(
            (rows[0]["body"], rows[0]["phone"]), (fields["Body"], RECIPIENT)
        )
        self.assertIsNone(rows[1]["body"])
        self.assertEqual(demo.client.request(inbox + "?offset=-1"), (200, rows))
        self.assertEqual(demo.client.request(inbox + "?offset=1"), (200, rows[1:]))
        self.assertEqual(dentist.request(inbox)[0], 403)
        self.assertEqual(operator.request(inbox)[0], 403)
        self.assertEqual(outsider.request(inbox), (200, []))
        encrypted = postgres(
            f"SELECT protected_message FROM odonto.whatsapp_inbox WHERE message_sid='{message_sid}';"
        )
        self.assertNotIn(fields["Body"], encrypted)
        self.assertNotIn(RECIPIENT, encrypted)

        item_id = rows[0]["id"]
        resolve = f"{inbox}/{item_id}/resolve"
        self.assertEqual(outsider.request(resolve, "PUT")[0], 404)
        self.assertEqual(dentist.request(resolve, "PUT")[0], 403)
        with ThreadPoolExecutor(max_workers=2) as concurrent:
            responses = [
                concurrent.submit(account.request, resolve, "PUT")
                for account in (reception, demo.client)
            ]
            self.assertEqual([attempt.result()[0] for attempt in responses], [204, 204])
        self.assertEqual(
            postgres(f"""
            SELECT count(*) FROM odonto.audit
            WHERE clinic_id='{DEMO}' AND object_id='{item_id}' AND action='whatsapp.inbox.resolved';
            """),
            "1",
        )
        self.assertEqual(reception.request(inbox), (200, rows[1:]))

        postgres(f"""
            UPDATE odonto.whatsapp_inbox SET received_at=now()-interval '8 days', expires_at=now()-interval '1 day'
            WHERE message_sid='{review_sid}';
            """)
        self.assertEqual(reception.request(inbox), (200, []))
        self.assertEqual(
            reception.request(f"{inbox}/{rows[1]['id']}/resolve", "PUT")[0], 404
        )
        self.assertEqual(
            postgres(f"""
            SELECT count(*) FROM odonto.whatsapp_inbox WHERE message_sid='{review_sid}';
            """),
            "1",
        )
        postgres("SELECT odonto.purge_transient_data(now());")
        self.assertEqual(
            postgres(f"""
            SELECT count(*) FROM odonto.whatsapp_inbox WHERE message_sid='{review_sid}';
            """),
            "0",
        )
        self.assertEqual(sent_messages(), [])
        self.assertEqual(operator.request(grant, "DELETE")[0], 204)
        postgres(f"DELETE FROM odonto.whatsapp_opt_out WHERE clinic_id='{DEMO}';")

    def test_V2_28_to_33_assisted_sender_lifecycle(self):
        admin, other = self.demo.client, ClinicFixture()
        operator, _, _ = self.demo.actor_client("operator")
        own = "/clinic/whatsapp/sender-link"
        ops = f"/operations/clinics/{DEMO}/whatsapp/sender-link"
        outsider_ops = f"/operations/clinics/{other.clinic}/whatsapp/sender-link"
        sender = "+12025550118"
        request = {"sender": sender, "source": "clinic_number"}

        self.assertEqual(admin.request(own), (200, []))
        for invalid in (None, "12025550118", "+1 2025550118"):
            self.assertEqual(
                admin.request(own, "POST", dict(request, sender=invalid))[1]["code"],
                "invalid_sender",
            )
        self.assertEqual(
            admin.request(own, "POST", dict(request, source="purchased"))[1]["code"],
            "invalid_sender_source",
        )
        second_admin, _, _ = self.demo.actor_client("admin")
        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(
                pool.map(
                    lambda client: client.request(own, "POST", request),
                    (admin, second_admin),
                )
            )
        status, pending = responses[0]
        self.assertEqual(status, 200, pending)
        self.assertEqual(responses[0], responses[1])
        self.assertEqual(pending["state"], "pending")
        link = pending["id"]
        self.assertEqual(admin.request(own), (200, [pending]))
        self.assertEqual(operator.request(ops), (200, [pending]))
        self.assertEqual(other.client.request(own), (200, []))
        self.assertEqual(other.client.request(f"{own}/{link}", "DELETE")[0], 404)
        self.assertEqual(
            admin.request(own, "POST", dict(request, source="existing_twilio"))[1][
                "code"
            ],
            "sender_link_state",
        )
        self.assertEqual(
            operator.request(f"{outsider_ops}/{link}/verify", "POST")[0], 404
        )
        self.assertEqual(
            operator.request(
                f"{ops}/{link}/decision", "POST", {"decision": "approved"}
            )[1]["code"],
            "sender_link_state",
        )
        self.assertEqual(
            operator.request(f"{ops}/{link}/decision", "POST", {"decision": "publish"})[
                1
            ]["code"],
            "invalid_sender_link_decision",
        )

        status, outside_pending = other.client.request(own, "POST", request)
        self.assertEqual(status, 200, outside_pending)
        outside_link = outside_pending["id"]
        self.assertEqual(
            operator.request(f"{outsider_ops}/{outside_link}/verify", "POST")[1][
                "code"
            ],
            "sender_ownership_unverified",
        )
        # Simulate an independently verified reservation already persisted by an earlier fixture.
        postgres(
            f"UPDATE odonto.whatsapp_sender_links SET state='verified' WHERE id='{outside_link}';"
        )
        self.assertEqual(
            operator.request(f"{ops}/{link}/verify", "POST")[1]["code"], "sender_in_use"
        )
        status, rejected = operator.request(
            f"{outsider_ops}/{outside_link}/decision", "POST", {"decision": "rejected"}
        )
        self.assertEqual((status, rejected["state"]), (200, "rejected"))
        status, verified = operator.request(f"{ops}/{link}/verify", "POST")
        self.assertEqual((status, verified["state"]), (200, "verified"))
        self.assertEqual(
            operator.request(f"{ops}/{link}/verify", "POST"), (200, verified)
        )
        status, approved = operator.request(
            f"{ops}/{link}/decision", "POST", {"decision": "approved"}
        )
        self.assertEqual((status, approved["state"]), (200, "approved"))
        self.assertEqual(
            operator.request(f"{ops}/{link}/verify", "POST"), (200, approved)
        )
        self.assertEqual(
            operator.request(
                f"{ops}/{link}/decision", "POST", {"decision": "approved"}
            ),
            (200, approved),
        )
        self.assertEqual(admin.request(f"{own}/{link}", "DELETE")[0], 204)
        self.assertEqual(admin.request(f"{own}/{link}", "DELETE")[0], 204)
        self.assertEqual(admin.request(own)[1][0]["state"], "detached")
        self.assertEqual(
            operator.request(f"{ops}/{link}/verify", "POST")[1]["code"],
            "sender_link_state",
        )
        self.assertEqual(
            operator.request(
                f"{ops}/{link}/decision", "POST", {"decision": "rejected"}
            )[1]["code"],
            "sender_link_state",
        )

        status, replacement = admin.request(
            own, "POST", dict(request, source="existing_twilio")
        )
        self.assertEqual((status, replacement["state"]), (200, "pending"))
        self.assertNotEqual(replacement["id"], link)
        replacement_path = f"{ops}/{replacement['id']}"
        self.assertEqual(
            operator.request(f"{replacement_path}/verify", "POST")[1]["code"],
            "sender_ownership_unverified",
        )
        status, rejected = operator.request(
            f"{replacement_path}/decision", "POST", {"decision": "rejected"}
        )
        self.assertEqual((status, rejected["state"]), (200, "rejected"))
        self.assertEqual(
            operator.request(
                f"{replacement_path}/decision", "POST", {"decision": "rejected"}
            ),
            (200, rejected),
        )
        status, wrong_sender = admin.request(
            own, "POST", dict(request, sender="+12025550119")
        )
        self.assertEqual(status, 200, wrong_sender)
        self.assertEqual(
            operator.request(f"{ops}/{wrong_sender['id']}/verify", "POST")[1]["code"],
            "sender_ownership_unverified",
        )
        self.assertEqual(admin.request(f"{own}/{wrong_sender['id']}", "DELETE")[0], 204)

        events = postgres(
            f"SELECT action FROM odonto.audit WHERE object_id='{link}' ORDER BY id;"
        ).splitlines()
        self.assertEqual(
            events,
            [
                f"whatsapp.sender_link.{state}"
                for state in ("requested", "verified", "approved", "detached")
            ],
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.whatsapp_channels WHERE sender='{sender}';"
            ).strip(),
            "0",
        )
        self.assertEqual(sent_messages(), [])

    def test_V2_34_to_38_quota_blocks_releases_and_reconciles(self):
        clinic, other = ClinicFixture(), ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        reception, _, _ = clinic.actor_client("reception")
        dentist, _, _ = clinic.actor_client("dentist", clinic.dentist)
        set_whatsapp_local_hour(clinic.clinic, 12)
        own = "/clinic/whatsapp/quota"
        ops = f"/operations/clinics/{clinic.clinic}/whatsapp/quota"
        other_ops = f"/operations/clinics/{other.clinic}/whatsapp/quota"
        cycle = str(uuid4())
        cycle_path = f"{ops}/cycles/{cycle}"
        now = datetime.now(UTC)
        interval = {
            "startsAt": (now - timedelta(days=1)).isoformat(),
            "endsAt": (now + timedelta(days=1)).isoformat(),
            "capacity": 1,
        }
        account = {"subaccount": "fixture-quota-first", "paused": False}
        self.assertEqual(reception.request(own), (200, []))
        self.assertEqual(dentist.request(own)[0], 403)
        self.assertEqual(
            operator.request(cycle_path, "PUT", interval)[1]["code"], "quota_conflict"
        )
        for bad in (None, "fixture-valido\n", "AC" + "0" * 32):
            self.assertEqual(
                operator.request(
                    f"{ops}/account", "PUT", dict(account, subaccount=bad)
                )[1]["code"],
                "quota_subaccount",
            )
        self.assertEqual(operator.request(f"{ops}/account", "PUT", account)[0], 204)
        self.assertEqual(operator.request(f"{ops}/account", "PUT", account)[0], 204)
        self.assertEqual(
            operator.request(
                f"{ops}/account", "PUT", dict(account, subaccount="fixture-outro")
            )[1]["code"],
            "quota_subaccount",
        )
        self.assertEqual(
            operator.request(f"{other_ops}/account", "PUT", account)[1]["code"],
            "quota_conflict",
        )
        empty_cycle = f"{ops}/cycles/{'0' * 8}-0000-0000-0000-{'0' * 12}"
        self.assertEqual(
            operator.request(empty_cycle, "PUT", interval)[1]["code"], "quota_cycle"
        )
        for bad in (
            dict(interval, startsAt="0001-01-01T00:00:00Z"),
            dict(interval, capacity=0),
            dict(interval, capacity=801),
            dict(interval, endsAt=interval["startsAt"]),
        ):
            self.assertEqual(
                operator.request(cycle_path, "PUT", bad)[1]["code"], "quota_cycle"
            )
        self.assertEqual(operator.request(cycle_path, "PUT", interval)[0], 204)
        self.assertEqual(operator.request(cycle_path, "PUT", interval)[0], 204)
        self.assertEqual(
            operator.request(cycle_path, "PUT", dict(interval, capacity=2))[1]["code"],
            "quota_cycle",
        )
        self.assertEqual(
            operator.request(f"{ops}/cycles/{uuid4()}", "PUT", interval)[1]["code"],
            "quota_conflict",
        )
        self.assertEqual(operator.request(f"{other_ops}/cycles/{cycle}")[0], 404)
        self.assertEqual(clinic.client.request(own)[1][0]["alert"], "normal")
        self.assertEqual(other.client.request(own), (200, []))

        browser_slots = clinic.availability()[1]
        status, booking = clinic.client.request(
            "/appointments",
            "POST",
            {
                "context": clinic.context(),
                "start": browser_slots["slots"][0]["start"],
                "quoteKey": browser_slots["quote"]["key"],
            },
        )
        self.assertEqual(status, 201, booking)
        appointment = booking["id"]
        channel = f"/operations/clinics/{clinic.clinic}/whatsapp"
        self.assertEqual(
            operator.request(
                channel, "PUT", {"sender": "+12025550128", "enabled": True}
            )[0],
            204,
        )
        postgres(
            f"UPDATE odonto.patients SET whatsapp=true WHERE id='{clinic.patient}';"
        )

        def queue(kind, *, due=True):
            run_at = "now()" if due else "now()+interval '1 day'"
            return int(
                postgres(f"""
                INSERT INTO odonto.whatsapp_jobs (clinic_id,appointment_id,kind,starts_at,run_at)
                SELECT clinic_id,id,'{kind}',starts_at,{run_at} FROM odonto.appointments WHERE id='{appointment}'
                RETURNING id;
            """)
            )

        def outcome(job, expected):
            check = f"SELECT state FROM odonto.whatsapp_jobs WHERE id={job}"
            self.assertEqual(await_query(check, expected), expected)

        def reconcile(job, state, cost=5000, statement="fixture-line1"):
            return operator.request(
                f"{cycle_path}/deliveries/{job}",
                "PUT",
                {"state": state, "costMicroUsd": cost, "statementRef": statement},
            )

        baseline = len(sent_messages())
        self.assertEqual(
            operator.request(f"{ops}/account", "PUT", dict(account, paused=True))[0],
            204,
        )
        self.assertTrue(clinic.client.request(own)[1][0]["paused"])
        outcome(queue("receipt"), "quota_blocked")
        self.assertEqual(operator.request(f"{ops}/account", "PUT", account)[0], 204)

        rejected = queue("reschedule")
        outcome(rejected, "failed")
        self.assertEqual(clinic.client.request(own)[1][0]["available"], 1)
        self.assertEqual(reconcile(rejected, "released", cost=1000)[0], 204)
        self.assertEqual(
            reconcile(rejected, "accepted")[1]["code"], "quota_reconciliation"
        )

        uncertain = queue("receipt")
        outcome(uncertain, "review")
        self.assertEqual(clinic.client.request(own)[1][0]["alert"], "limit")
        outcome(queue("reminder"), "quota_blocked")
        self.assertEqual(
            reconcile(uncertain, "invalid")[1]["code"], "quota_reconciliation"
        )
        for cost, statement in (
            (None, "fixture-line2"),
            (-1, "fixture-line2"),
            (100000000001, "fixture-line2"),
            (5000, None),
            (5000, "invalid"),
        ):
            self.assertEqual(
                reconcile(uncertain, "released", cost, statement)[1]["code"],
                "quota_reconciliation",
            )
        self.assertEqual(
            reconcile(uncertain, "released", statement="fixture-line1")[1]["code"],
            "quota_conflict",
        )
        self.assertEqual(reconcile(9999, "released")[0], 404)
        self.assertEqual(
            reconcile(uncertain, "released", statement="fixture-line2")[0], 204
        )
        self.assertEqual(
            reconcile(uncertain, "released", statement="fixture-line2")[0], 204
        )
        outcome(uncertain, "failed")
        self.assertEqual(clinic.client.request(own)[1][0]["available"], 1)

        postgres(
            f"INSERT INTO odonto.whatsapp_opt_out (clinic_id,phone,created_at) VALUES ('{clinic.clinic}','+5511911112222',now());"
        )
        outcome(queue("receipt"), "superseded")
        self.assertEqual(clinic.client.request(own)[1][0]["available"], 1)
        postgres(
            f"DELETE FROM odonto.whatsapp_opt_out WHERE clinic_id='{clinic.clinic}';"
        )

        jobs = [queue("reminder", due=False), queue("reminder", due=False)]

        def reserve(job):
            return postgres(
                f"SELECT odonto.reserve_whatsapp_quota('{clinic.clinic}',{job},now());"
            )

        with ThreadPoolExecutor(max_workers=2) as executor:
            concurrent = list(executor.map(reserve, jobs))
        self.assertCountEqual(concurrent, ["held", "blocked"])
        winner = jobs[concurrent.index("held")]
        self.assertEqual(reserve(winner), "retained")
        postgres(f"UPDATE odonto.whatsapp_jobs SET run_at=now() WHERE id={winner};")
        outcome(winner, "review")
        self.assertEqual(
            reconcile(winner, "released", statement="fixture-line3")[0], 204
        )

        accepted = queue("reminder")
        outcome(accepted, "simulated")
        report = operator.request(cycle_path)[1]
        self.assertEqual(
            (
                report["accepted"],
                report["released"],
                report["costPending"],
                report["costMicroUsd"],
            ),
            (1, 3, 1, 11000),
        )
        for job, expected in ((accepted, "simulated"), (rejected, "failed")):
            postgres(f"UPDATE odonto.whatsapp_jobs SET state='pending' WHERE id={job};")
            outcome(job, expected)
        self.assertEqual(
            reconcile(accepted, "accepted", statement="fixture-line4")[0], 204
        )
        self.assertEqual(operator.request(cycle_path)[1]["costMicroUsd"], 16000)
        self.assertNotIn("subaccount", clinic.client.request(own)[1][0])

        # No early top-up. A later consecutive cycle is considered only after its start.
        adjacent = dict(
            interval,
            startsAt=interval["endsAt"],
            endsAt=(now + timedelta(days=2)).isoformat(),
        )
        adjacent_path = f"{ops}/cycles/{uuid4()}"
        self.assertEqual(operator.request(adjacent_path, "PUT", adjacent)[0], 204)
        self.assertEqual(clinic.client.request(own)[1][0]["available"], 0)
        boundary_job = queue("receipt", due=False)
        boundary = adjacent["startsAt"]
        self.assertEqual(
            postgres(
                f"SELECT odonto.reserve_whatsapp_quota('{clinic.clinic}',{boundary_job},'{boundary}');"
            ),
            "held",
        )
        self.assertEqual(operator.request(adjacent_path)[1]["pendingReview"], 1)
        self.assertEqual(operator.request(cycle_path)[1]["pendingReview"], 0)
        self.assertEqual(len(sent_messages()), baseline)

    def test_WAP_10_rejects_bad_callback_signature_and_wrong_sender_or_account(self):
        sample = {
            "AccountSid": ACCOUNT,
            "MessageSid": "SM" + "0" * 32,
            "MessageStatus": "delivered",
            "From": "whatsapp:" + SENDER,
            "To": "whatsapp:" + RECIPIENT,
        }
        self.assertEqual(callback(STATUS, sample, token="different-token"), 403)
        self.assertEqual(
            callback(STATUS, sample, signature_origin="https://dev.modoclinica.com"),
            403,
        )
        self.assertEqual(
            callback(STATUS, dict(sample, From="whatsapp:+12025550109")), 403
        )
        self.assertEqual(callback(STATUS, dict(sample, AccountSid="unknown")), 403)
        self.assertEqual(
            callback(STATUS, dict(sample, To="whatsapp:+12025550109")), 403
        )
        self.assertEqual(callback(STATUS, dict(sample, MessageSid="not-a-sid")), 400)
        self.assertEqual(callback(STATUS + "?unexpected=1", sample), 403)

    def test_WAP_11_demo_retains_early_delivery_and_never_sends_a_fourth_message(self):
        demo, other = self.demo, ClinicFixture()
        operator, _, _ = demo.actor_client("operator")
        grant = f"/operations/clinics/{DEMO}/demonstration"
        config = f"/operations/clinics/{DEMO}/whatsapp"
        self.assertEqual(operator.request(config, "PUT", {"enabled": True})[0], 403)
        self.assertEqual(
            operator.request(
                grant, "PUT", {"plan": "clinic", "reason": "Ensaio sintético"}
            )[0],
            200,
        )
        self.assertEqual(operator.request(config, "PUT", {"enabled": True})[0], 204)
        postgres(
            f"UPDATE odonto.patients SET whatsapp=true,phone='{RECIPIENT}' WHERE id='{demo.patient}';"
        )
        for _ in range(2):
            self.book()
        postgres(
            f"UPDATE odonto.whatsapp_jobs SET run_at=now() WHERE clinic_id='{DEMO}' AND kind='reminder';"
        )
        terminal = f"SELECT count(*) FROM odonto.whatsapp_jobs WHERE clinic_id='{DEMO}' AND state IN ('delivered','accepted','superseded');"
        self.assertEqual(await_query(terminal, "4"), "4")
        self.assertEqual(other.client.request("/clinic/whatsapp/activity"), (200, []))
        messages = sent_messages()
        self.assertEqual(len(messages), 3)
        for message in messages:
            self.assertEqual(message["From"], "whatsapp:" + SENDER)
            self.assertEqual(message["To"], "whatsapp:" + RECIPIENT)
            self.assertEqual(
                message["StatusCallback"], "https://modoclinica.com" + STATUS
            )
            self.assertEqual(len(json.loads(message["ContentVariables"])), 3)
        activity = demo.client.request("/clinic/whatsapp/activity")[1]
        self.assertEqual(
            sorted(job["state"] for job in activity), ["delivered"] * 3 + ["superseded"]
        )
        delivered_sid = messages[0]["sid"]
        sample = {
            "AccountSid": ACCOUNT,
            "MessageSid": delivered_sid,
            "From": "whatsapp:" + SENDER,
            "To": "whatsapp:" + RECIPIENT,
        }
        for status in (
            "queued",
            "sending",
            "sent",
            "read",
            "failed",
            "undelivered",
            "unknown",
        ):
            self.assertEqual(callback(STATUS, dict(sample, MessageStatus=status)), 204)
        self.assertEqual(
            postgres(
                f"SELECT state FROM odonto.whatsapp_jobs WHERE provider_sid='{delivered_sid}';"
            ),
            "delivered",
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.whatsapp_callbacks WHERE message_sid='{delivered_sid}' AND status='unknown';"
            ),
            "0",
        )
        message = next(send for send in messages if send["ContentSid"].endswith("02"))
        reply = {
            "AccountSid": ACCOUNT,
            "MessageSid": "SM" + "a" * 32,
            "From": "whatsapp:" + RECIPIENT,
            "To": "whatsapp:" + SENDER,
            "ButtonPayload": "confirmar_horario",
            "OriginalRepliedMessageSid": message["sid"],
        }
        self.assertEqual(callback(INBOUND, reply), 200)
        self.assertEqual(callback(INBOUND, reply), 200)
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.appointment_events WHERE clinic_id='{DEMO}' AND action='whatsapp_confirmed';"
            ),
            "1",
        )
        active_receipt = postgres(f"""
            SELECT j.provider_sid FROM odonto.whatsapp_jobs j
            JOIN odonto.appointments a ON a.id=j.appointment_id AND a.clinic_id=j.clinic_id
            WHERE j.clinic_id='{DEMO}' AND j.kind='receipt' AND j.state='delivered'
              AND a.status='scheduled';
            """)
        self.assertTrue(active_receipt)
        postgres(
            f"UPDATE odonto.patients SET phone='+12025550103' WHERE id='{demo.patient}';"
        )
        changed_phone = "SM" + "7" * 32
        self.assertEqual(
            callback(
                INBOUND,
                dict(
                    reply,
                    MessageSid=changed_phone,
                    OriginalRepliedMessageSid=active_receipt,
                ),
            ),
            200,
        )
        self.assertEqual(
            postgres(f"""
            SELECT kind FROM odonto.whatsapp_inbox WHERE clinic_id='{DEMO}' AND message_sid='{changed_phone}';
            """),
            "confirmation_review",
        )
        self.assertEqual(
            postgres(f"""
            SELECT status FROM odonto.appointments
            WHERE id=(SELECT appointment_id FROM odonto.whatsapp_jobs WHERE provider_sid='{active_receipt}');
            """),
            "scheduled",
        )
        postgres(
            f"UPDATE odonto.patients SET phone='{RECIPIENT}' WHERE id='{demo.patient}';"
        )
        self.assertEqual(
            callback(INBOUND, dict(reply, MessageSid="SM" + "6" * 32)), 200
        )
        self.assertEqual(
            postgres(f"""
            SELECT count(*) FROM odonto.whatsapp_inbox
            WHERE clinic_id='{DEMO}' AND message_sid='SM66666666666666666666666666666666';
            """),
            "0",
        )
        self.assertEqual(
            callback(
                INBOUND,
                dict(
                    reply,
                    MessageSid="SM" + "c" * 32,
                    OriginalRepliedMessageSid=active_receipt,
                ),
            ),
            200,
        )
        self.assertEqual(
            postgres(f"""
            SELECT count(*) FROM odonto.appointment_events
            WHERE clinic_id='{DEMO}' AND action='whatsapp_confirmed';
            """),
            "2",
        )
        postgres(f"""
            UPDATE odonto.appointments SET status='scheduled'
            WHERE id=(SELECT appointment_id FROM odonto.whatsapp_jobs WHERE provider_sid='{active_receipt}');
            UPDATE odonto.whatsapp_jobs SET invalidated_at=now() WHERE provider_sid='{active_receipt}';
            """)
        self.assertEqual(
            callback(
                INBOUND,
                dict(
                    reply,
                    MessageSid="SM" + "d" * 32,
                    OriginalRepliedMessageSid=active_receipt,
                ),
            ),
            200,
        )
        self.assertEqual(
            postgres(f"""
            SELECT count(*) FROM odonto.appointment_events
            WHERE clinic_id='{DEMO}' AND action='whatsapp_confirmed';
            """),
            "2",
        )
        self.assertEqual(
            callback(INBOUND, dict(reply, MessageSid="SM" + "b" * 32, Body="SAIR")), 200
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.whatsapp_opt_out WHERE clinic_id='{DEMO}';"
            ),
            "1",
        )
        status, availability = demo.availability()
        self.assertEqual(status, 200, availability)
        status, appointment = demo.client.request(
            "/appointments",
            "POST",
            {
                "context": demo.context(),
                "start": availability["slots"][0]["start"],
                "quoteKey": availability["quote"]["key"],
            },
        )
        self.assertEqual(status, 201, appointment)
        outcome = f"SELECT state FROM odonto.whatsapp_jobs WHERE appointment_id='{appointment['id']}' AND kind='receipt';"
        self.assertEqual(await_query(outcome, "superseded"), "superseded")
        self.assertEqual(len(sent_messages()), 3)

        postgres(f"DELETE FROM odonto.whatsapp_opt_out WHERE clinic_id='{DEMO}';")
        appointment_id = appointment["id"]
        exclusions = (
            (
                "UPDATE odonto.whatsapp_channels SET enabled=false",
                "UPDATE odonto.whatsapp_channels SET enabled=true",
                f"WHERE clinic_id='{DEMO}'",
                "starts_at",
            ),
            (
                "UPDATE odonto.patients SET whatsapp=false",
                "UPDATE odonto.patients SET whatsapp=true",
                f"WHERE id='{demo.patient}'",
                "starts_at",
            ),
            (
                "UPDATE odonto.patients SET phone=NULL",
                f"UPDATE odonto.patients SET phone='{RECIPIENT}'",
                f"WHERE id='{demo.patient}'",
                "starts_at",
            ),
            (
                "UPDATE odonto.patients SET phone='+12025550109'",
                f"UPDATE odonto.patients SET phone='{RECIPIENT}'",
                f"WHERE id='{demo.patient}'",
                "starts_at",
            ),
            ("SELECT 1", "SELECT 1", "", "now()-interval '1 minute'"),
        )
        for setup, restore, selector, start in exclusions:
            postgres(f"{setup} {selector};")
            job = int(
                postgres(f"""
                INSERT INTO odonto.whatsapp_jobs (clinic_id,appointment_id,kind,starts_at,run_at)
                SELECT clinic_id,id,'receipt',{start},now() FROM odonto.appointments WHERE id='{appointment_id}' RETURNING id;
                """)
            )
            check = f"SELECT state FROM odonto.whatsapp_jobs WHERE id={job} AND reserved_at IS NULL;"
            self.assertEqual(await_query(check, "superseded"), "superseded")
            postgres(f"{restore} {selector};")
        self.assertEqual(len(sent_messages()), 3)
        self.assertEqual(operator.request(grant, "DELETE")[0], 204)
        self.assertEqual(callback(INBOUND, reply), 403)

    def configure_attempts(self, outcomes):
        demo = self.demo
        demo.day += timedelta(days=7)
        operator, _, _ = demo.actor_client("operator")
        grant = f"/operations/clinics/{DEMO}/demonstration"
        config = f"/operations/clinics/{DEMO}/whatsapp"
        postgres(f"""
            DELETE FROM odonto.whatsapp_jobs WHERE clinic_id='{DEMO}';
            DELETE FROM odonto.whatsapp_opt_out WHERE clinic_id='{DEMO}';
            UPDATE odonto.patients SET whatsapp=true,phone='{RECIPIENT}' WHERE id='{demo.patient}';
            """)
        fixture("reset", outcomes)
        self.assertEqual(
            operator.request(
                grant, "PUT", {"plan": "clinic", "reason": "Retentativas sintéticas"}
            )[0],
            200,
        )
        self.assertEqual(operator.request(config, "PUT", {"enabled": True})[0], 204)

    @staticmethod
    def job_result(appointment, kind="receipt"):
        return f"""
            SELECT state || ':' || attempts FROM odonto.whatsapp_jobs
            WHERE appointment_id='{appointment}' AND kind='{kind}';
            """

    def test_WAP_11_retries_explicit_429_and_retains_uncertain_outcome_for_review(self):
        self.configure_attempts([429, 201, 503])
        self.assertEqual(
            await_query(self.job_result(self.book()), "delivered:2"), "delivered:2"
        )
        interrupted = self.book()
        self.assertEqual(
            await_query(self.job_result(interrupted), "review:1"), "review:1"
        )
        postgres(f"""
            UPDATE odonto.whatsapp_jobs SET state='sending', reserved_at=now()-interval '6 minutes'
            WHERE appointment_id='{interrupted}' AND kind='receipt';
            """)
        self.assertEqual(
            await_query(self.job_result(interrupted), "review:1"), "review:1"
        )
        self.assertEqual(
            await_query(self.job_result(self.book()), "superseded:0"), "superseded:0"
        )
        attempts = fixture("attempts")
        self.assertEqual([row["status"] for row in attempts], [429, 201, 503])
        self.assertGreaterEqual(attempts[1]["at"] - attempts[0]["at"], 3)
        self.assertEqual(len(sent_messages()), 1)

    def test_WAP_11_http_date_and_missing_retry_header_use_backoff_before_definite_refusal(
        self,
    ):
        self.configure_attempts(
            [
                {"status": 429, "retry_after": "date"},
                {"status": 429},
                400,
            ]
        )
        self.assertEqual(
            await_query(self.job_result(self.book()), "failed:3"), "failed:3"
        )
        attempts = fixture("attempts")
        self.assertEqual([row["status"] for row in attempts], [429, 429, 400])
        self.assertGreaterEqual(attempts[1]["at"] - attempts[0]["at"], 2)
        self.assertGreaterEqual(attempts[2]["at"] - attempts[1]["at"], 4)
        self.assertEqual(sent_messages(), [])

    def test_WAP_11_retry_after_expiry_and_unknown_receipt_never_send_again(self):
        self.configure_attempts(
            [
                {"status": 429, "retry_after": 100_000_000},
                {"status": 201, "body": {"sid": ""}},
            ]
        )
        self.assertEqual(
            await_query(self.job_result(self.book()), "failed:1"), "failed:1"
        )
        appointment = self.book()
        self.assertEqual(
            await_query(self.job_result(appointment), "review:1"), "review:1"
        )
        postgres(f"""
            WITH moved AS (
              UPDATE odonto.appointments SET starts_at=now()+interval '30 minutes',
                 ends_at=now()+interval '1 hour', busy_start=now()+interval '30 minutes', busy_end=now()+interval '1 hour'
              WHERE id='{appointment}' RETURNING id,starts_at
            )
            UPDATE odonto.whatsapp_jobs j
            SET starts_at=moved.starts_at,run_at=now()
            FROM moved WHERE j.appointment_id=moved.id AND j.kind='reminder';
            """)
        self.assertEqual(
            await_query(self.job_result(appointment, "reminder"), "superseded:0"),
            "superseded:0",
        )
        self.assertEqual([row["status"] for row in fixture("attempts")], [429, 201])
        self.assertEqual(sent_messages(), [])


if __name__ == "__main__":
    main()
