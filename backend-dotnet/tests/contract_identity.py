"""Account-link single use, expiry, and local SMTP recovery."""

from concurrent.futures import ThreadPoolExecutor
import base64
import hashlib
import json
import re
from secrets import token_hex
import struct
import threading
import time
import unittest
from urllib.request import urlopen
from uuid import uuid4

from contract_clinic import ClinicFixture
from http_support import Client, MAILPIT, totp
from stack_sql import (
    compose_command,
    db_tool,
    docker,
    postgres,
    postgres_transaction,
    wait_for_postgres,
)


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


class PasswordChangeContract(unittest.TestCase):
    def test_ID_14_requires_current_password_and_revokes_sessions_and_links(self):
        clinic = ClinicFixture()
        current, user, email = clinic.actor_client("reception")
        path = "/auth/change-password"
        original_password = "Demo-local-only-2026!"
        new_password = "Senha-alterada-em-QA-2026!"
        body = {
            "currentPassword": original_password,
            "password": new_password,
            "confirmation": new_password,
        }
        self.assertEqual(current.request(path, "POST", body)[0], 401)
        # Reuse the seeded demo hash without consuming an extra request in the login rate limit.
        previous_hash = postgres(f"""
            UPDATE odonto.users SET password_hash = (
                SELECT password_hash FROM odonto.users WHERE email = 'recepcao@clinica.example.test'
            ) WHERE id = '{user}' RETURNING password_hash;
        """)
        self.assertTrue(previous_hash)
        other = Client()
        other.session_token = token_hex(32).upper()
        digest = hashlib.sha256(other.session_token.encode()).hexdigest().upper()
        postgres(f"""
            INSERT INTO odonto.sessions (token_hash, user_id, expires_at)
            VALUES ('{digest}', '{user}', now() + interval '1 hour');
        """)
        link(user, "reset", 60)
        self.assertEqual(Client().request(path, "POST", body)[0], 401)
        self.assertEqual(
            current.request(path, "POST", body, request_header=False)[0], 403
        )
        for payload, expected in (
            (dict(body, confirmation="outra"), "invalid_password"),
            (
                dict(
                    body, password="Modo Clínica@2026", confirmation="Modo Clínica@2026"
                ),
                "weak_password",
            ),
            (
                dict(body, password="123456789012", confirmation="123456789012"),
                "weak_password",
            ),
            (dict(body, currentPassword=""), "invalid_current_password"),
            (dict(body, currentPassword="senha-incorreta"), "invalid_current_password"),
            (
                dict(body, password=original_password, confirmation=original_password),
                "password_unchanged",
            ),
        ):
            with self.subTest(expected=expected):
                status, problem = current.request(path, "POST", payload)
                self.assertEqual((status, problem["code"]), (400, expected))
        self.assertEqual(other.request("/auth/me")[0], 200)
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.mail_outbox WHERE recipient='{email}';"
            ),
            "0",
        )
        self.assertEqual(current.request(path, "POST", body)[0], 204)
        self.assertEqual(current.request("/auth/me")[0], 401)
        self.assertEqual(other.request("/auth/me")[0], 401)
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.account_links WHERE user_id = '{user}';"
            ),
            "0",
        )
        # Check the committed Identity V3 payload without using the shared login quota.
        stored = base64.b64decode(
            postgres(f"SELECT password_hash FROM odonto.users WHERE id = '{user}';")
        )
        algorithm, iterations, salt_size = struct.unpack(">III", stored[1:13])
        self.assertEqual((stored[0], algorithm), (1, 2))
        salt = stored[13 : 13 + salt_size]
        key = stored[13 + salt_size :]
        self.assertEqual(
            hashlib.pbkdf2_hmac(
                "sha512", new_password.encode(), salt, iterations, len(key)
            ),
            key,
        )

        def change_notices():
            return [
                item
                for item in mailbox("messages")["messages"]
                if any(recipient["Address"] == email for recipient in item["To"])
            ]

        notices = await_condition(
            "Password change notice not delivered", change_notices
        )
        self.assertEqual(len(notices), 1)
        self.assertEqual(notices[0]["Subject"], "Senha alterada")
        text = mailbox("message/" + notices[0]["ID"])["Text"]
        self.assertIn("as sessões anteriores foram encerradas", text)
        self.assertNotIn(original_password, text)
        self.assertNotIn(new_password, text)


class LinkUseContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.clinic = ClinicFixture()

    def test_ASVS_01_common_password_does_not_consume_invite_or_reset(self):
        for purpose, path in (
            ("invite", "/auth/accept-invite"),
            ("reset", "/auth/reset"),
        ):
            with self.subTest(purpose=purpose):
                previous, user, _ = self.clinic.actor_client("reception")
                token, digest = link(user, purpose, 60)
                weak = "123456789012"
                status, problem = Client().request(
                    path,
                    "POST",
                    {"token": token, "password": weak, "confirmation": weak},
                )
                self.assertEqual(status, 400)
                self.assertEqual(problem["code"], "weak_password")
                self.assertEqual(previous.request("/auth/me")[0], 200)
                self.assertEqual(
                    postgres(
                        f"SELECT password_hash IS NULL FROM odonto.users WHERE id='{user}';"
                    ),
                    "t",
                )
                self.assertEqual(
                    postgres(
                        f"SELECT count(*) FROM odonto.account_links WHERE token_hash='{digest}';"
                    ),
                    "1",
                )
                candidate = "Rota-347-cafe-plantacao-QA!"
                self.assertEqual(
                    Client().request(
                        path,
                        "POST",
                        {
                            "token": token,
                            "password": candidate,
                            "confirmation": candidate,
                        },
                    )[0],
                    204,
                )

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
        token = re.search(r"aceitar-convite#token=([A-F0-9]{64})", message)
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
        match = re.search(r"redefinir-senha#token=([A-F0-9]{64})", received["Text"])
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


class IdentityDecisionContract(unittest.TestCase):
    def test_ID_07_login_bounds_share_the_same_response(self):
        credentials = {
            "email": "recepcao@clinica.example.test",
            "password": "Demo-local-only-2026!",
        }

        # Use a separate synthetic source address so login cases have independent rate limits.
        for changes in (
            {"email": "unknown@example.test"},
            {"email": None},
            {"email": "a" * 255},
            {"password": None},
            {"password": "x" * 257},
        ):
            with self.subTest(changes=changes):
                result = db_tool(
                    "wget",
                    "-T",
                    "5",
                    "-S",
                    "-O",
                    "-",
                    "--header",
                    "X-Odonto-Request: 1",
                    "--header",
                    "Content-Type: application/json",
                    "--post-data",
                    json.dumps(dict(credentials, **changes)),
                    "http://api:8080/api/v1/auth/login",
                    check=False,
                )
                self.assertIn("HTTP/1.1 401 Unauthorized", result.stderr)
                self.assertEqual(result.stdout, "")

    def test_ID_11_recovery_hides_missing_short_and_oversized_addresses(self):
        client = Client()
        for body in ({}, {"email": "ab"}, {"email": "x" * 255}):
            with self.subTest(body=body):
                self.assertEqual(
                    client.request("/auth/recover", "POST", body), (202, None)
                )
        self.assertEqual(
            postgres("""
            SELECT count(*) FROM odonto.recovery_requests
             WHERE email IN ('','ab',repeat('x',255));
        """),
            "0",
        )

    def test_ID_12_malformed_reset_inputs_do_not_consume_valid_link(self):
        f = ClinicFixture()
        previous, user, _ = f.actor_client("reception")
        token, digest = link(user, "reset", 120)
        password = "Redefinicao-segura!"
        body = {"token": token, "password": password, "confirmation": password}
        cases = (
            ({"token": None}, "invalid_link"),
            ({"token": "A" * 63}, "invalid_link"),
            ({"token": "Y" * 64}, "invalid_link"),
            ({"password": None}, "invalid_password"),
            ({"password": "x" * 11}, "invalid_password"),
            ({"password": "x" * 129}, "invalid_password"),
            ({"confirmation": password.lower()}, "invalid_password"),
        )
        for changes, code in cases:
            with self.subTest(changes=changes):
                status, problem = Client().request(
                    "/auth/reset", "POST", dict(body, **changes)
                )
                self.assertEqual((status, problem.get("code")), (400, code))
        self.assertEqual(previous.request("/auth/me")[0], 200)
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.account_links WHERE token_hash='{digest}';"
            ),
            "1",
        )
        self.assertEqual(Client().request("/auth/reset", "POST", body), (204, None))
        self.assertEqual(previous.request("/auth/me")[0], 401)

    def test_ID_01_mfa_rejects_invalid_lengths_and_unknown_challenge_without_session(
        self,
    ):
        client = Client()
        challenge = "F" * 64
        requests = (
            {"challenge": None, "code": "123456"},
            {"challenge": challenge[:-1], "code": "123456"},
            {"challenge": challenge, "code": None},
            {"challenge": challenge, "code": "12345"},
            {"challenge": challenge, "code": "1" * 33},
            {"challenge": challenge, "code": "123456"},
        )
        for body in requests:
            with self.subTest(body=body):
                status, problem = client.request("/auth/mfa/verify", "POST", body)
                self.assertEqual((status, problem.get("code")), (401, "invalid_mfa"))
                self.assertIsNone(client.response_headers.get("Set-Cookie"))

    def test_ID_01_mfa_challenge_without_secret_cannot_issue_session(self):
        clinic = ClinicFixture()
        _, user, _ = clinic.actor_client("admin")
        client = Client()
        token = token_hex(32).upper()
        digest = hashlib.sha256(token.encode()).hexdigest().upper()
        postgres(f"""
            DELETE FROM odonto.sessions WHERE user_id='{user}';
            INSERT INTO odonto.mfa_challenges (user_id, token_hash, expires_at)
            VALUES ('{user}', '{digest}', now()+interval '5 minutes');
            """)
        status, response = client.request(
            "/auth/mfa/verify", "POST", {"challenge": token, "code": "012345"}
        )
        self.assertEqual((status, response["code"]), (401, "invalid_mfa"))
        self.assertIsNone(client.response_headers.get("Set-Cookie"))
        self.assertEqual(
            postgres(f"SELECT count(*) FROM odonto.sessions WHERE user_id='{user}';"),
            "0",
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.mfa_recovery_codes WHERE user_id='{user}';"
            ),
            "0",
        )

    def test_ID_01_superseded_challenge_cannot_issue_session_while_waiting_for_user_lock(
        self,
    ):
        clinic = ClinicFixture()
        _, user, email = clinic.actor_client("admin")
        client = Client()
        postgres(f"""
            DELETE FROM odonto.sessions WHERE user_id='{user}';
            UPDATE odonto.users SET password_hash=(
                SELECT password_hash FROM odonto.users WHERE email='recepcao@clinica.example.test'
            ) WHERE id='{user}';
            """)
        login = db_tool(
            "wget",
            "-q",
            "-T",
            "5",
            "-O",
            "-",
            "--header",
            "X-Odonto-Request: 1",
            "--header",
            "Content-Type: application/json",
            "--post-data",
            json.dumps({"email": email, "password": "Demo-local-only-2026!"}),
            "http://api:8080/api/v1/auth/login",
        )
        challenge = json.loads(login.stdout)
        self.assertTrue(challenge["enrollment"])
        lock_name = f"mfa-revoke-{uuid4()}"
        with (
            ThreadPoolExecutor(max_workers=1) as pool,
            postgres_transaction() as execute,
        ):
            execute(
                f"SET application_name = '{lock_name}'; "
                f"SELECT id FROM odonto.users WHERE id='{user}' FOR UPDATE;"
            )
            wait_for_postgres(
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity "
                f"WHERE application_name = '{lock_name}' AND state='idle in transaction' "
                "AND query LIKE '%FOR UPDATE%');",
                "The test transaction did not lock the user",
            )
            request = pool.submit(
                client.request,
                "/auth/mfa/verify",
                "POST",
                {
                    "challenge": challenge["challenge"],
                    "code": totp(challenge["secret"]),
                },
            )
            wait_for_postgres(
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity "
                "WHERE wait_event_type='Lock' AND query LIKE '%mfa_challenges%FOR UPDATE OF u%');",
                "The verifier had not reached the user lock",
            )
            execute(
                f"DELETE FROM odonto.mfa_challenges WHERE user_id='{user}'; COMMIT;"
            )
            status, problem = request.result(timeout=8)
        self.assertEqual((status, problem["code"]), (401, "invalid_mfa"))
        self.assertIsNone(client.response_headers.get("Set-Cookie"))
        self.assertEqual(
            postgres(f"SELECT count(*) FROM odonto.sessions WHERE user_id='{user}';"),
            "0",
        )

    def test_CM_07_operator_rejects_malformed_slugs_before_provisioning(self):
        f = ClinicFixture()
        operator, _, _ = f.actor_client("operator")
        identifier = uuid4().hex
        body = {
            "name": "Clínica QA",
            "plan": "clinic",
            "adminName": "Admin QA",
            "adminEmail": f"{identifier}@example.test",
        }
        for slug in (f"-{identifier}", f"{identifier}-", f"{identifier}_"):
            with self.subTest(slug=slug):
                status, problem = operator.request(
                    "/operations/clinics", "POST", dict(body, slug=slug)
                )
                self.assertEqual((status, problem.get("code")), (400, "invalid_slug"))
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.users WHERE email='{body['adminEmail']}';"
            ),
            "0",
        )

    def test_ID_05_activation_is_idempotent_and_only_applies_to_staff_in_clinic(self):
        f = ClinicFixture()
        client = f.client
        staff, user, _ = f.actor_client("reception")
        route = f"/clinic/users/{user}/active"
        self.assertEqual(client.request(route, "PUT", {"value": False}), (204, None))
        self.assertEqual(staff.request("/auth/me")[0], 401)
        status, problem = client.request(f"/clinic/users/{user}/reissue", "POST")
        self.assertEqual((status, problem.get("code")), (409, "invite_unavailable"))
        for _ in range(2):
            self.assertEqual(client.request(route, "PUT", {"value": True}), (204, None))
        self.assertEqual(staff.request("/auth/me")[0], 401)
        foreign = ClinicFixture()
        self.assertEqual(
            client.request(
                f"/clinic/users/{foreign.actor}/active", "PUT", {"value": False}
            )[0],
            404,
        )
        self.assertEqual(foreign.client.request("/auth/me")[0], 200)
        status, problem = client.request(
            f"/clinic/users/{f.actor}/notes-access", "PUT", {"value": True}
        )
        self.assertEqual((status, problem.get("code")), (400, "invalid_notes_role"))
        relevant = [
            event["action"]
            for event in client.request("/clinic/audit")[1]
            if event["objectId"] == user
        ]
        self.assertCountEqual(relevant, ["users.deactivated", "users.activated"])

    def test_ID_03_general_invites_allow_admin_but_reject_dentist_role(self):
        f = ClinicFixture()
        route = "/clinic/users/invite"
        body = {"email": f"{uuid4().hex}@example.test", "name": "Conta de teste"}
        status, problem = f.client.request(route, "POST", dict(body, role="dentist"))
        self.assertEqual((status, problem.get("code")), (400, "invalid_role"))
        status, created = f.client.request(route, "POST", dict(body, role="admin"))
        self.assertEqual(status, 201, created)
        user = next(
            item
            for item in f.client.request("/clinic/users")[1]
            if item["id"] == created["id"]
        )
        self.assertEqual((user["role"], user["pendingInvite"]), ("admin", True))
