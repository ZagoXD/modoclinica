"""Real HTTP with a synthetic Twilio sender, callbacks and destination."""

import json
import os
from unittest import TestCase, main
from urllib.error import HTTPError
from urllib.request import Request, urlopen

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

    def test_WAP_11_retries_explicit_429_and_retains_uncertain_outcome_for_review(self):
        demo = self.demo
        operator, _, _ = demo.actor_client("operator")
        grant = f"/operations/clinics/{DEMO}/demonstration"
        config = f"/operations/clinics/{DEMO}/whatsapp"
        postgres(f"""
            DELETE FROM odonto.whatsapp_jobs WHERE clinic_id='{DEMO}';
            DELETE FROM odonto.whatsapp_opt_out WHERE clinic_id='{DEMO}';
            UPDATE odonto.patients SET whatsapp=true,phone='{RECIPIENT}' WHERE id='{demo.patient}';
            """)
        fixture("reset", [429, 201, 503])
        self.assertEqual(
            operator.request(
                grant, "PUT", {"plan": "clinic", "reason": "Retentativas sintéticas"}
            )[0],
            200,
        )
        self.assertEqual(operator.request(config, "PUT", {"enabled": True})[0], 204)

        def receipt(appointment):
            return f"""
                SELECT state || ':' || attempts FROM odonto.whatsapp_jobs
                WHERE appointment_id='{appointment}' AND kind='receipt';
                """

        self.assertEqual(
            await_query(receipt(self.book()), "delivered:2"), "delivered:2"
        )
        interrupted = self.book()
        self.assertEqual(await_query(receipt(interrupted), "review:1"), "review:1")
        postgres(f"""
            UPDATE odonto.whatsapp_jobs SET state='sending', reserved_at=now()-interval '6 minutes'
            WHERE appointment_id='{interrupted}' AND kind='receipt';
            """)
        self.assertEqual(await_query(receipt(interrupted), "review:1"), "review:1")
        self.assertEqual(
            await_query(receipt(self.book()), "superseded:0"), "superseded:0"
        )
        attempts = fixture("attempts")
        self.assertEqual([row["status"] for row in attempts], [429, 201, 503])
        self.assertGreaterEqual(attempts[1]["at"] - attempts[0]["at"], 3)
        self.assertEqual(len(sent_messages()), 1)


if __name__ == "__main__":
    main()
