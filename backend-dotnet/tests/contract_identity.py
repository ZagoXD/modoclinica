"""Account-link single use, expiry, and local SMTP recovery."""

from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import re
from secrets import token_hex
import threading
import time
import unittest
from urllib.request import urlopen

from contract_clinic import ClinicFixture
from http_support import Client, MAILPIT
from stack_sql import compose_command, docker, postgres


def await_condition(description, check, seconds=18):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        result = check()
        if result:
            return result
        time.sleep(0.25)
    raise AssertionError(description)


def link(user, purpose, seconds):
    if purpose not in {"reset", "invite"} or not isinstance(seconds, int):
        raise ValueError("Invalid synthetic link fixture")
    token = token_hex(32).upper()
    digest = hashlib.sha256(token.encode()).hexdigest().upper()
    postgres(f"""
        INSERT INTO odonto.account_links (token_hash,user_id,purpose,expires_at,created_at)
        VALUES ('{digest}','{user}','{purpose}',now()+make_interval(secs=>{seconds}),
                now()-interval '5 minutes');
    """)
    return token, digest


class LinkUseContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.clinic = ClinicFixture()

    def race_link(self, purpose, path):
        previous, user, _ = self.clinic.actor_client("reception")
        token, digest = link(user, purpose, 60)
        self.assertEqual(previous.request("/auth/me")[0], 200)
        barrier = threading.Barrier(2, timeout=5)
        passwords = ["Aceite-comando-um!", "Aceite-comando-dois!"]

        def submit(index):
            candidate = passwords[index]
            barrier.wait()
            return index, Client().request(
                path,
                "POST",
                {"token": token, "password": candidate, "confirmation": candidate},
            )

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(submit, range(2)))
        self.assertEqual(
            sorted(response[0] for _, response in results), [204, 400], results
        )
        loser = next(response[1] for _, response in results if response[0] == 400)
        self.assertEqual(loser["code"], "invalid_link")
        self.assertEqual(previous.request("/auth/me")[0], 401)
        self.assertEqual(
            postgres(
                f"SELECT password_hash IS NOT NULL FROM odonto.users WHERE id='{user}';"
            ),
            "t",
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.account_links WHERE token_hash='{digest}';"
            ),
            "0",
        )
        self.assertEqual(
            postgres(f"""
            SELECT count(*) FROM odonto.audit
             WHERE actor_id='{user}' AND action='auth.{purpose}.completed';
        """),
            "1",
        )

    def test_ID_12_reset_consumes_a_link_exactly_once_under_concurrent_submission(self):
        self.race_link("reset", "/auth/reset")

    def test_ID_13_invite_consumes_a_link_exactly_once_under_concurrent_submission(
        self,
    ):
        self.race_link("invite", "/auth/accept-invite")

    def test_ID_13_expired_invitation_does_not_revoke_existing_session_or_mark_used(
        self,
    ):
        previous, user, _ = self.clinic.actor_client("reception")
        token, digest = link(user, "invite", -1)
        password = "Aceite-expirado!"
        status, error = Client().request(
            "/auth/accept-invite",
            "POST",
            {"token": token, "password": password, "confirmation": password},
        )
        self.assertEqual((status, error["code"]), (400, "invalid_link"))
        self.assertEqual(previous.request("/auth/me")[0], 200)
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.account_links WHERE token_hash='{digest}';"
            ),
            "1",
        )

    def test_ID_12_rejects_an_invite_token_in_the_reset_route(self):
        previous, user, _ = self.clinic.actor_client("reception")
        token, _ = link(user, "invite", 60)
        password = "Aceite-finalidade!"
        body = {"token": token, "password": password, "confirmation": password}
        status, error = Client().request("/auth/reset", "POST", body)
        self.assertEqual((status, error["code"]), (400, "invalid_link"))
        self.assertEqual(previous.request("/auth/me")[0], 200)
        self.assertEqual(
            Client().request("/auth/accept-invite", "POST", body), (204, None)
        )

    def test_ID_04_reissuing_invitation_invalidates_previous_link(self):
        _, user, email = self.clinic.actor_client("reception")
        previous, _ = link(user, "invite", 60)
        admin = self.clinic.client
        self.assertEqual(admin.request(f"/clinic/users/{user}/reissue", "POST")[0], 204)

        def latest_mail():
            for item in mailbox("messages")["messages"]:
                if item["Subject"] == "Convite para a Modo Clínica" and any(
                    recipient["Address"] == email for recipient in item["To"]
                ):
                    return mailbox("message/" + item["ID"])["Text"]
            return None

        message = await_condition(
            "Replacement invitation was not delivered", latest_mail
        )
        token = re.search(r"aceitar-convite\?token=([A-F0-9]{64})", message)
        self.assertIsNotNone(token)
        self.assertNotEqual(token[1], previous)
        password = "Convite-reemitido-QA!"
        body = {"token": previous, "password": password, "confirmation": password}
        status, problem = Client().request("/auth/accept-invite", "POST", body)
        self.assertEqual((status, problem["code"]), (400, "invalid_link"))
        self.assertEqual(
            Client().request("/auth/accept-invite", "POST", dict(body, token=token[1])),
            (204, None),
        )


def mailbox(path):
    with urlopen(MAILPIT + "/api/v1/" + path, timeout=5) as response:
        return json.load(response)


class MailDeliveryContract(unittest.TestCase):
    def test_OP_03_recovers_from_smtp_outage_without_duplicate_or_token_in_log(self):
        _, user, email = ClinicFixture().actor_client("reception")
        postgres(f"""
            UPDATE odonto.users SET password_hash = (
                SELECT password_hash FROM odonto.users WHERE email='recepcao@clinica.example.test'
            ) WHERE id='{user}';
        """)
        compose = compose_command()
        docker(*compose, "stop", "mailpit")
        try:
            self.assertEqual(
                Client().request("/auth/recover", "POST", {"email": email}), (202, None)
            )
            attempts = await_condition(
                "No persisted SMTP retry",
                lambda: postgres(f"""
                SELECT attempts FROM odonto.mail_outbox
                 WHERE recipient='{email}' AND attempts>0;
            """),
            )
            self.assertGreater(int(attempts), 0)
        finally:
            docker(*compose, "start", "mailpit")
        postgres(
            f"UPDATE odonto.mail_outbox SET next_attempt_at=now() WHERE recipient='{email}';"
        )

        def delivered():
            try:
                messages = mailbox("messages")["messages"]
            except OSError:
                return []
            return [
                item
                for item in messages
                if any(recipient["Address"] == email for recipient in item["To"])
            ]

        messages = await_condition("Queued email never reached Mailpit", delivered)
        self.assertEqual(len(messages), 1)
        self.assertEqual(messages[0]["Subject"], "Modo Clínica: redefina sua senha")
        received = mailbox("message/" + messages[0]["ID"])
        match = re.search(r"redefinir-senha\?token=([A-F0-9]{64})", received["Text"])
        self.assertIsNotNone(match)
        await_condition(
            "Delivered message is still present in the outbox",
            lambda: postgres(
                f"SELECT count(*) FROM odonto.mail_outbox WHERE recipient='{email}';"
            )
            == "0",
        )
        self.assertEqual(
            Client().request("/auth/recover", "POST", {"email": email}), (202, None)
        )
        await_condition(
            "Worker did not process duplicate recovery request",
            lambda: postgres(
                f"SELECT count(*) FROM odonto.recovery_requests WHERE email='{email}';"
            )
            == "0",
        )
        self.assertEqual(len(delivered()), 1)
        logs = docker(*compose, "logs", "--no-color", "api")
        text = logs.stdout + logs.stderr
        self.assertIn("Transactional email", text)
        self.assertIn("unavailable", text)
        self.assertNotIn(match[1], text)
        self.assertNotIn(email, text)
