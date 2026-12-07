"""Exercise the C# API against the isolated Compose stack."""

import concurrent.futures
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import unittest
import uuid
from urllib.request import urlopen
from pathlib import Path

import contract_access
import contract_boundaries
import contract_decisions
import contract_clinic
import contract_identity
import contract_operation
import contract_phone_lines
import contract_pilot
import contract_billing_notices
import contract_release
import contract_site_domains
import contract_domain_quotes
import contract_domain_exits
import contract_schedule
from http_support import BASE, MAILPIT, Client, documented_operations, totp
from stack_sql import compose_command, postgres


class SessionContract(unittest.TestCase):
    def test_CT_01_published_openapi_matches_frontend_snapshot(self):
        server = BASE.removesuffix("/api/v1")
        with urlopen(server + "/openapi/v1.json", timeout=8) as response:
            published = json.load(response)
        published.pop("servers", None)
        snapshot = (
            Path(__file__).resolve().parents[2] / "frontend/src/shared/api/openapi.json"
        )
        expected = json.loads(snapshot.read_text(encoding="utf-8"))
        self.assertEqual(
            published, expected, "Atualize o snapshot com npm run openapi:update."
        )

    def test_CT_01_critical_openapi_schemas_preserve_client_contract(self):
        server = BASE.removesuffix("/api/v1")
        with urlopen(server + "/openapi/v1.json", timeout=8) as response:
            schemas = json.load(response)["components"]["schemas"]
        contract = Path(__file__).with_name("critical-openapi.json")
        expected = json.loads(contract.read_text(encoding="utf-8"))
        for name, schema in expected.items():
            with self.subTest(schema=name):
                self.assertIn(name, schemas)
                published = schemas[name]
                if "required" in published:
                    published["required"].sort()
                self.assertEqual(published, schema)

    def test_ID_08_refresh_rotates_cookie_and_revokes_the_old_session(self):
        current = Client()
        self.assertEqual(
            current.request(
                "/auth/login",
                "POST",
                {
                    "email": "recepcao@clinica.example.test",
                    "password": "Demo-local-only-2026!",
                    "remember": True,
                },
            )[0],
            204,
        )
        identity = current.request("/auth/me")
        self.assertEqual(identity[0], 200)
        previous = current.copy_session()
        token_hash = (
            hashlib.sha256(next(iter(previous.cookies)).value.encode())
            .hexdigest()
            .upper()
        )
        original_expiry = int(
            postgres(
                "UPDATE odonto.sessions SET expires_at = "
                "date_trunc('second', now()) + interval '15 minutes' "
                f"WHERE token_hash = '{token_hash}' "
                "RETURNING extract(epoch FROM expires_at)::bigint;"
            )
        )
        self.assertEqual(current.request("/auth/refresh", "POST"), (204, None))
        header = current.response_headers["Set-Cookie"].lower()
        self.assertIn("httponly", header)
        self.assertIn("samesite=strict", header)
        self.assertNotEqual(
            next(iter(previous.cookies)).value, next(iter(current.cookies)).value
        )
        self.assertEqual(original_expiry, next(iter(current.cookies)).expires)
        self.assertEqual(previous.request("/auth/me")[0], 401)
        self.assertEqual(previous.request("/auth/refresh", "POST")[0], 401)
        self.assertEqual(current.request("/auth/me"), identity)

    def test_ID_09_login_and_logout_revoke_the_previous_session_at_the_server(self):
        original = contract_clinic.ClinicFixture().client
        self.assertEqual(original.request("/auth/me")[0], 200)
        current = Client()
        current.session_token = original.session_token
        self.assertEqual(current.login("recepcao@consultorio.example.test")[0], 204)
        current.session_token = None
        self.assertEqual(current.request("/auth/me")[0], 200)
        self.assertEqual(original.request("/auth/me")[0], 401)
        previous = current.copy_session()
        self.assertEqual(current.request("/auth/logout", "POST"), (204, None))
        self.assertEqual(previous.request("/auth/me")[0], 401)
        self.assertEqual(previous.request("/auth/logout", "POST"), (204, None))

    def test_ID_08_remembered_session_survives_a_weekend_but_not_absolute_expiry(self):
        client = Client()
        self.assertEqual(
            client.request(
                "/auth/login",
                "POST",
                {
                    "email": "recepcao@clinica.example.test",
                    "password": "Demo-local-only-2026!",
                    "remember": True,
                },
            )[0],
            204,
        )
        for path, method in (("/auth/me", "GET"), ("/auth/refresh", "POST")):
            token_hash = (
                hashlib.sha256(next(iter(client.cookies)).value.encode())
                .hexdigest()
                .upper()
            )
            postgres(f"""
                UPDATE odonto.sessions
                SET last_seen_at = now() - interval '3 days'
                WHERE token_hash = '{token_hash}';
                """)
            self.assertEqual(
                client.request(path, method)[0], 200 if method == "GET" else 204
            )
        token_hash = (
            hashlib.sha256(next(iter(client.cookies)).value.encode())
            .hexdigest()
            .upper()
        )
        postgres(f"""
            UPDATE odonto.sessions SET expires_at = now() - interval '1 second'
            WHERE token_hash = '{token_hash}';
            """)
        self.assertEqual(client.request("/auth/me")[0], 401)
        self.assertEqual(client.request("/auth/refresh", "POST")[0], 401)

    def test_ID_08_rejects_inactive_and_absolutely_expired_sessions(self):
        for field, cutoff in (
            ("last_seen_at", "interval '31 minutes'"),
            ("expires_at", "interval '1 second'"),
        ):
            with self.subTest(field=field):
                client = contract_clinic.ClinicFixture().client
                token_hash = (
                    hashlib.sha256(client.session_token.encode()).hexdigest().upper()
                )
                postgres(
                    f"UPDATE odonto.sessions SET {field} = now() - {cutoff} "
                    f"WHERE token_hash = '{token_hash}';"
                )
                self.assertEqual(client.request("/auth/me")[0], 401)
                self.assertEqual(client.request("/auth/refresh", "POST")[0], 401)

    def test_ID_08_refresh_cannot_reissue_a_session_revoked_during_rotation(self):
        self.check_refresh_during_revocation(deactivate=False)

    def test_ID_05_refresh_cannot_reissue_session_of_user_deactivated_during_rotation(
        self,
    ):
        self.check_refresh_during_revocation(deactivate=True)

    def check_refresh_during_revocation(self, *, deactivate):
        fixture = contract_clinic.ClinicFixture()
        client = fixture.client
        token_hash = hashlib.sha256(client.session_token.encode()).hexdigest().upper()
        lock_name = f"session-renew-{uuid.uuid4()}"

        def wait_for_db(condition):
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                if postgres(condition) == "t":
                    return
                time.sleep(0.05)
            self.fail("Expected lock state was not reached")

        with (
            subprocess.Popen(
                [
                    "docker",
                    *compose_command(),
                    "exec",
                    "-T",
                    "postgres",
                    "psql",
                    "-XqAt",
                    "-v",
                    "ON_ERROR_STOP=1",
                    "-U",
                    "odonto_local",
                    "-d",
                    "odonto_v1",
                ],
                stdin=subprocess.PIPE,
                text=True,
            ) as locker,
            concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool,
        ):
            try:
                locker.stdin.write(
                    f"SET application_name = '{lock_name}';"
                    "BEGIN; LOCK TABLE odonto.users IN EXCLUSIVE MODE;\n"
                )
                locker.stdin.flush()
                wait_for_db(
                    "SELECT EXISTS (SELECT 1 FROM pg_locks l JOIN pg_stat_activity a "
                    "USING (pid) WHERE l.relation = 'odonto.users'::regclass "
                    f"AND l.mode = 'ExclusiveLock' AND l.granted AND a.application_name = '{lock_name}');"
                )
                refresh = pool.submit(client.request, "/auth/refresh", "POST")
                wait_for_db(
                    "SELECT EXISTS (SELECT 1 FROM pg_stat_activity "
                    "WHERE wait_event_type = 'Lock' AND query LIKE "
                    "'SELECT active FROM odonto.users%FOR UPDATE%');"
                )
                if deactivate:
                    locker.stdin.write(
                        f"UPDATE odonto.users SET active=false WHERE id='{fixture.actor}'; COMMIT;\n"
                    )
                    locker.stdin.flush()
                else:
                    postgres(
                        f"DELETE FROM odonto.sessions WHERE token_hash = '{token_hash}';"
                    )
            finally:
                locker.stdin.close()
                locker.wait(timeout=10)
            self.assertEqual(refresh.result(timeout=8)[0], 401)
            self.assertEqual(client.request("/auth/me")[0], 401)
            if deactivate:
                self.assertEqual(
                    postgres(
                        f"SELECT active::text FROM odonto.users WHERE id='{fixture.actor}';"
                    ),
                    "false",
                )
                self.assertEqual(
                    postgres(
                        f"SELECT token_hash FROM odonto.sessions WHERE user_id='{fixture.actor}';"
                    ),
                    token_hash,
                )

    def test_openapi_publishes_the_frontend_integration_points(self):
        server = BASE.removesuffix("/api/v1")
        with urlopen(server + "/openapi/v1.json", timeout=8) as response:
            document = json.load(response)
        self.assertEqual(document["info"]["title"], "Modo Clínica API")
        operations = documented_operations()
        ids = [case for case, _, _ in operations]
        self.assertEqual(len(ids), len(set(ids)), "IDs must be unique")
        documented = [f"{method} /api/v1{path}" for _, method, path in operations]
        paths = document["paths"]
        methods = {"get", "post", "put", "delete", "patch"}
        published = [
            f"{method.upper()} {path}"
            for path, operations in paths.items()
            for method in operations.keys() & methods
        ]
        self.assertCountEqual(published, documented)

    def test_private_responses_are_not_cacheable(self):
        client = Client()
        for route, status in (("/version", 200), ("/auth/me", 401)):
            self.assertEqual(client.request(route)[0], status)
            self.assertEqual(client.response_headers["Cache-Control"], "no-store")
            self.assertEqual(
                client.response_headers["X-Content-Type-Options"], "nosniff"
            )
            self.assertEqual(client.response_headers["X-Frame-Options"], "DENY")
            self.assertEqual(client.response_headers["Referrer-Policy"], "no-referrer")

    def test_two_dentists_in_same_clinic_have_distinct_patients_and_agendas(self):
        clients = [Client(), Client()]
        for number, client in enumerate(clients, 1):
            self.assertEqual(
                client.login(f"dentista{number}@clinica.example.test")[0], 204
            )
        identities = [client.request("/auth/me")[1] for client in clients]
        self.assertEqual(identities[0]["clinicId"], identities[1]["clinicId"])
        self.assertNotEqual(identities[0]["dentistId"], identities[1]["dentistId"])
        period = "?from=2026-01-10T00:00:00Z&until=2026-01-11T00:00:00Z"
        for index, client in enumerate(clients):
            own = identities[index]["dentistId"]
            other = identities[1 - index]["dentistId"]
            for route in ("/patients", "/appointments" + period):
                status, records = client.request(route)
                self.assertEqual(status, 200)
                self.assertEqual([record["dentistId"] for record in records], [own])
                separator = "&" if "?" in route else "?"
                self.assertEqual(
                    client.request(f"{route}{separator}dentistId={other}")[0], 404
                )
            other_patient = clients[1 - index].request("/patients")[1][0]["id"]
            other_visit = clients[1 - index].request("/appointments" + period)[1][0][
                "id"
            ]
            for route in (
                f"/patients/{other_patient}",
                f"/patients/{other_patient}/notes",
                f"/appointments/{other_visit}",
            ):
                self.assertEqual(client.request(route)[0], 404)

    def test_two_clinics_get_distinct_scopes_and_rotated_sessions(self):
        clinic = Client()
        office = Client()
        self.assertEqual(clinic.request("/auth/me")[0], 401)
        self.assertEqual(clinic.login("recepcao@clinica.example.test")[0], 204)
        self.assertEqual(office.login("recepcao@consultorio.example.test")[0], 204)
        clinic_status, first = clinic.request("/auth/me")
        office_status, second = office.request("/auth/me")
        self.assertEqual((clinic_status, office_status), (200, 200))
        self.assertNotEqual(first["clinicId"], second["clinicId"])
        self.assertEqual(first["role"], "reception")
        self.assertEqual(clinic.request("/auth/refresh", "POST")[0], 204)
        self.assertEqual(clinic.request("/auth/logout", "POST")[0], 204)
        self.assertEqual(clinic.request("/auth/me")[0], 401)
        self.assertEqual(office.request("/auth/me")[0], 200)

    def test_login_does_not_disclose_account_and_requires_request_header(self):
        client = Client()
        self.assertEqual(client.login("missing@example.test", "bad")[0], 401)
        self.assertEqual(client.login("recepcao@clinica.example.test", "bad")[0], 401)
        self.assertEqual(
            client.request("/auth/logout", "POST", request_header=False)[0], 403
        )


class RecoveryContract(unittest.TestCase):
    @staticmethod
    def mailbox(path):
        with urlopen(MAILPIT + "/api/v1/" + path, timeout=8) as message:
            return json.load(message)

    def test_real_local_email_single_use_and_session_revocation(self):
        email = "recuperacao@clinica.example.test"
        passwords = ("Demo-local-only-2026!", "Demo-local-reset-2026!")
        original = Client()
        current = passwords[0]
        if original.login(email, current)[0] != 204:
            current = passwords[1]
            self.assertEqual(original.login(email, current)[0], 204)
        updated = passwords[passwords.index(current) ^ 1]
        known_ids = {item["ID"] for item in self.mailbox("messages")["messages"]}
        client = Client()
        self.assertEqual(
            client.request("/auth/recover", "POST", {"email": email}), (202, None)
        )
        token = None
        deadline = time.monotonic() + 18
        while time.monotonic() < deadline and token is None:
            for item in self.mailbox("messages")["messages"]:
                if (
                    item["ID"] in known_ids
                    or item["Subject"] != "Modo Clínica: redefina sua senha"
                ):
                    continue
                message = self.mailbox(f"message/{item['ID']}")
                if not any(
                    recipient["Address"] == email for recipient in message["To"]
                ):
                    continue
                match = re.search(
                    r"redefinir-senha#token=([0-9A-F]{64})", message["Text"]
                )
                if match:
                    token = match[1]
                    break
            if token is None:
                time.sleep(0.5)
        self.assertIsNotNone(token)
        body = {"token": token, "password": updated, "confirmation": updated}
        self.assertEqual(client.request("/auth/reset", "POST", body)[0], 204)
        self.assertEqual(client.request("/auth/reset", "POST", body)[0], 400)
        self.assertEqual(original.request("/auth/me")[0], 401)
        self.assertEqual(client.login(email, updated)[0], 204)


class MfaContract(unittest.TestCase):
    def test_privileged_account_requires_second_factor(self):
        client = Client()
        email = "admin@clinica.example.test"
        status, challenge = client.login(email)
        self.assertEqual(status, 202)
        self.assertEqual(client.request("/auth/me")[0], 401)
        self.assertEqual(
            client.request(
                "/auth/mfa/verify",
                "POST",
                {"challenge": challenge["challenge"], "code": "bad-mfa"},
            )[0],
            401,
        )
        if not challenge["enrollment"]:
            return  # The live enrollment scenario is exercised on every fresh CI database.
        self.assertIn("issuer=Modo%20Cl%C3%ADnica", challenge["uri"])
        status, result = client.request(
            "/auth/mfa/verify",
            "POST",
            {"challenge": challenge["challenge"], "code": totp(challenge["secret"])},
        )
        self.assertEqual(status, 200)
        actor = client.request("/auth/me")[1]
        self.assertEqual(actor["role"], "admin")
        self.assertEqual(client.request("/auth/refresh", "POST")[0], 204)
        self.assertEqual(
            postgres(
                f"SELECT mfa_verified FROM odonto.sessions WHERE user_id='{actor['id']}';"
            ),
            "t",
        )
        self.check_multi_record_export(client)
        code = result["recoveryCodes"][0]
        other = Client()
        status, second = other.login(email)
        self.assertEqual(status, 202)
        self.assertFalse(second["enrollment"])
        self.assertEqual(
            other.request(
                "/auth/mfa/verify",
                "POST",
                {"challenge": second["challenge"], "code": code},
            )[0],
            200,
        )
        user_id = client.request("/auth/me")[1]["id"]
        token, _ = contract_identity.link(user_id, "reset", 60)
        password = "Administrador-redefinido-QA!"
        self.assertEqual(
            client.request(
                "/auth/reset",
                "POST",
                {"token": token, "password": password, "confirmation": password},
            ),
            (204, None),
        )
        self.assertEqual(other.request("/auth/me")[0], 401)
        another = Client()
        status, third = another.login(email, password)
        self.assertEqual(status, 202)
        self.assertFalse(third["enrollment"])
        self.assertEqual(
            another.request(
                "/auth/mfa/verify",
                "POST",
                {"challenge": third["challenge"], "code": code},
            )[0],
            401,
        )

    def check_multi_record_export(self, admin):
        status, patients = admin.request(
            "/patients/search", "POST", {"search": "52998224725"}
        )
        self.assertEqual(status, 200)
        patient_ids = {patient["id"] for patient in patients}
        self.assertEqual(len(patient_ids), 2)
        self.assertEqual(len({patient["dentistId"] for patient in patients}), 2)
        status, protocol = admin.request(
            "/privacy/requests",
            "POST",
            {"kind": "access", "patientIds": sorted(patient_ids)},
        )
        self.assertEqual(status, 201)
        path = f"/privacy/requests/{protocol['id']}"
        self.assertEqual(
            admin.request(path + "/verify", "POST", {"identityVerified": True})[0], 204
        )
        self.assertEqual(admin.request(path + "/export", "POST")[0], 200)
        status, bundle = admin.request(path + "/download", "POST")
        self.assertEqual(status, 200)
        self.assertEqual(
            {subject["patientId"] for subject in bundle["subjects"]}, patient_ids
        )
        self.assertEqual(admin.request(path + "/download", "POST")[0], 404)
        audit = admin.request("/clinic/audit")[1]
        events = {
            entry["action"] for entry in audit if entry["objectId"] == protocol["id"]
        }
        self.assertIn("privacy.export.downloaded", events)


class BillingContract(unittest.TestCase):
    def test_catalog_and_idempotent_simulator(self):
        operator = Client()
        plans = operator.request("/plans")[1]
        self.assertEqual([plan["monthlyBrl"] for plan in plans], [79, 149])
        status, challenge = operator.login("operacao@odonto.example.test")
        self.assertEqual(status, 202)
        if not challenge["enrollment"]:
            return  # Use the clean CI database for mutation scenarios.
        self.assertEqual(
            operator.request(
                "/auth/mfa/verify",
                "POST",
                {
                    "challenge": challenge["challenge"],
                    "code": totp(challenge["secret"]),
                },
            )[0],
            200,
        )
        reception = Client()
        self.assertEqual(reception.login("recepcao@consultorio.example.test")[0], 204)
        clinic_id = reception.request("/auth/me")[1]["clinicId"]
        route = f"/operations/clinics/{clinic_id}/subscription"
        event = {
            "eventId": str(uuid.uuid4()),
            "sequence": 2,
            "plan": "solo",
            "overdueSince": "2020-01-01",
        }
        self.assertEqual(reception.request(route, "PUT", event)[0], 403)
        status, result = operator.request(route, "PUT", event)
        self.assertEqual(status, 200, result)
        self.assertEqual(result["state"]["code"], "suspended")
        self.assertEqual(
            reception.request("/clinic/subscription")[1]["code"], "suspended"
        )
        self.assertEqual(operator.request(route, "PUT", event)[0], 200)
        stale = dict(event, eventId=str(uuid.uuid4()), sequence=1, overdueSince=None)
        self.assertEqual(
            operator.request(route, "PUT", stale)[1]["state"]["code"], "suspended"
        )
        current = dict(stale, eventId=str(uuid.uuid4()), sequence=3)
        self.assertEqual(
            operator.request(route, "PUT", current)[1]["state"]["code"], "active"
        )
        self.provision_and_accept_invite(operator, reception)

    def provision_and_accept_invite(self, operator, reception):
        suffix = uuid.uuid4().hex[:10]
        email = f"admin-{suffix}@example.test"
        provision = {
            "slug": f"piloto-{suffix}",
            "name": "Clínica Piloto",
            "plan": "solo",
            "adminEmail": email,
            "adminName": "Admin Piloto",
        }
        self.assertEqual(
            reception.request("/operations/clinics", "POST", provision)[0], 403
        )
        self.assertEqual(
            operator.request("/operations/clinics", "POST", provision)[0], 201
        )
        self.assertEqual(
            operator.request("/operations/clinics", "POST", provision)[0], 409
        )
        end = time.monotonic() + 15
        token = None
        while time.monotonic() < end and token is None:
            for item in RecoveryContract.mailbox("messages")["messages"]:
                if item["Subject"] != "Convite para a Modo Clínica":
                    continue
                message = RecoveryContract.mailbox(f"message/{item['ID']}")
                if not any(
                    recipient["Address"] == email for recipient in message["To"]
                ):
                    continue
                match = re.search(
                    r"aceitar-convite#token=([0-9A-F]{64})", message["Text"]
                )
                if match:
                    token = match[1]
                    break
            if token is None:
                time.sleep(0.5)
        self.assertIsNotNone(token)
        admin = Client()
        password = "Demo-new-owner-2026!"
        body = {"token": token, "password": password, "confirmation": password}
        self.assertEqual(admin.request("/auth/accept-invite", "POST", body)[0], 204)
        self.assertEqual(admin.request("/auth/accept-invite", "POST", body)[0], 400)
        status, challenge = admin.login(email, password)
        self.assertEqual(status, 202)
        self.assertEqual(
            admin.request(
                "/auth/mfa/verify",
                "POST",
                {
                    "challenge": challenge["challenge"],
                    "code": totp(challenge["secret"]),
                },
            )[0],
            200,
        )
        self.configure_unit(admin, reception)
        self.check_support(admin, operator)
        self.check_interest(reception, operator)

    def check_interest(self, reception, operator):
        visitor = Client()
        interest = {
            "name": "Pessoa de Teste",
            "clinic": "Clínica Local",
            "email": "interesse@example.test",
        }
        self.assertEqual(
            visitor.request("/interests", "POST", dict(interest, email="bad"))[0], 400
        )
        status, reply = visitor.request("/interests", "POST", interest)
        self.assertEqual(status, 201, reply)
        self.assertEqual(set(reply), {"protocol"})
        self.assertEqual(reception.request("/operations/interests")[0], 403)
        self.assertEqual(
            operator.request("/operations/interests")[1][0]["id"], reply["protocol"]
        )

    def check_support(self, admin, operator):
        clinic_id = admin.request("/auth/me")[1]["clinicId"]
        route = f"/operations/support/{clinic_id}/diagnostics"
        self.assertEqual(operator.request(route)[0], 404)
        status, grant = admin.request(
            "/clinic/support-grants",
            "POST",
            {
                "operatorEmail": "operacao@odonto.example.test",
                "ticket": "LOCAL-01",
                "purpose": "Verificar configuração",
                "minutes": 30,
            },
        )
        self.assertEqual(status, 201, grant)
        status, diagnostics = operator.request(route)
        self.assertEqual(status, 200, diagnostics)
        self.assertEqual(diagnostics["id"], clinic_id)
        self.assertEqual(operator.request("/patients")[0], 403)
        self.assertEqual(
            admin.request(f"/clinic/support-grants/{grant['id']}/revoke", "POST")[0],
            204,
        )
        self.assertEqual(operator.request(route)[0], 404)

    def configure_unit(self, admin, other_clinic):
        status, settings = admin.request("/clinic/settings")
        self.assertEqual(status, 200, settings)
        self.assertEqual(settings["slotMinutes"], 30)
        body = {
            "code": "MATRIZ",
            "name": "Unidade Matriz",
            "address": "Rua Local 100",
            "city": "São Paulo",
            "uf": "SP",
            "active": True,
        }
        status, created = admin.request("/units", "POST", body)
        self.assertEqual(status, 201, created)
        unit_id = created["id"]
        self.assertEqual(
            admin.request("/units", "POST", dict(body, code="FILIAL"))[0], 409
        )
        self.assertEqual(other_clinic.request(f"/units/{unit_id}/hours")[0], 404)
        self.assertEqual(
            admin.request(
                f"/units/{unit_id}/hours/1", "PUT", {"opens": 540, "closes": 480}
            )[0],
            400,
        )
        self.assertEqual(
            admin.request(
                f"/units/{unit_id}/hours/1", "PUT", {"opens": 480, "closes": 1080}
            )[0],
            204,
        )
        self.assertEqual(
            admin.request(
                f"/units/{unit_id}/exceptions/2026-12-07",
                "PUT",
                {"opens": None, "closes": None},
            )[0],
            204,
        )
        status, calendar = admin.request(f"/units/{unit_id}/hours")
        self.assertEqual(status, 200, calendar)
        self.assertEqual(calendar["weekly"][0]["opens"], 480)
        self.assertIsNone(calendar["exceptions"][0]["opens"])
        self.configure_dentist(admin, other_clinic, unit_id)

    def configure_dentist(self, admin, other_clinic, unit_id):
        specialty_status, specialty = admin.request(
            "/specialties", "POST", {"name": "Clínica Geral", "active": True}
        )
        self.assertEqual(specialty_status, 201, specialty)
        name = "Dentista Sintético"
        contact = f"dentista-{uuid.uuid4().hex[:8]}@example.test"
        draft = {"name": name, "state": "draft", "email": contact}
        status, created = admin.request("/dentists", "POST", draft)
        self.assertEqual(status, 201, created)
        dentist_id = created["id"]
        dentist = f"/dentists/{dentist_id}"
        self.assertEqual(other_clinic.request(dentist)[0], 404)
        self.assertEqual(
            admin.request(dentist, "PUT", dict(draft, state="active"))[0], 400
        )
        self.assertEqual(
            admin.request(f"{dentist}/units/{unit_id}", "PUT", {"room": "Sala 1"})[0],
            204,
        )
        active = dict(
            draft,
            state="active",
            cro="00123",
            croUf="SP",
            specialties=[specialty["id"]],
        )
        self.assertEqual(admin.request(dentist, "PUT", active)[0], 204)
        self.assertEqual(
            admin.request(
                f"{dentist}/units/{unit_id}/hours/1",
                "PUT",
                {"opens": 480, "closes": 1080, "step": 30},
            )[0],
            204,
        )
        status, detail = admin.request(dentist)
        self.assertEqual(status, 200, detail)
        self.assertEqual(detail["dentist"]["cro"], "00123")
        self.assertEqual(detail["hours"][0]["step"], 30)
        self.assertEqual(admin.request(dentist + "/invite", "POST")[0], 201)
        self.assertEqual(
            admin.request(
                "/clinic/users/invite",
                "POST",
                {"name": "Recepção", "email": f"limit-{contact}", "role": "reception"},
            )[0],
            409,
        )
        self.configure_catalog(
            admin, other_clinic, unit_id, dentist_id, specialty["id"]
        )

    def configure_catalog(self, admin, other_clinic, unit_id, dentist_id, specialty_id):
        insurer_input = {"name": "Operadora Sintética", "active": True}
        status, insurer = admin.request("/insurers", "POST", insurer_input)
        self.assertEqual(status, 201, insurer)
        plan_input = {
            "name": "Plano de Testes",
            "insurerId": insurer["id"],
            "active": True,
        }
        status, plan = admin.request("/insurance-plans", "POST", plan_input)
        self.assertEqual(status, 201, plan)
        procedure_input = {
            "name": "Avaliação",
            "code": "AV01",
            "duration": 30,
            "basePrice": 150,
            "active": True,
            "specialtyId": specialty_id,
            "dentistIds": [dentist_id],
        }
        status, procedure = admin.request("/procedures", "POST", procedure_input)
        self.assertEqual(status, 201, procedure)
        self.assertEqual(
            admin.request(
                "/procedures", "POST", dict(procedure_input, code="X", basePrice=-1)
            )[0],
            400,
        )
        self.assertEqual(other_clinic.request("/insurance-plans")[1], [])
        self.assertEqual(admin.request("/procedures")[1][0]["dentistIds"], [dentist_id])
        self.assertEqual(
            admin.request(
                "/insurers/" + insurer["id"], "PUT", dict(insurer_input, active=False)
            )[0],
            204,
        )
        self.assertFalse(admin.request("/insurance-plans")[1][0]["available"])
        self.assertEqual(
            admin.request("/insurers/" + insurer["id"], "PUT", insurer_input)[0], 204
        )
        self.configure_patient(
            admin, other_clinic, unit_id, dentist_id, plan["id"], procedure["id"]
        )

    def configure_patient(
        self, admin, other_clinic, unit_id, dentist_id, plan_id, procedure_id
    ):
        patient = {
            "dentistId": dentist_id,
            "name": "Paciente Sintética",
            "ageGroup": "adult",
            "phone": "+55 (11) 98765-4321",
            "planId": plan_id,
            "card": "D00001",
            "state": "active",
        }
        status, created = admin.request("/patients", "POST", patient)
        self.assertEqual(status, 201, created)
        patient_id = created["id"]
        route = f"/patients/{patient_id}"
        self.assertEqual(other_clinic.request(route)[0], 404)
        self.assertEqual(admin.request(route)[1]["card"], "D00001")
        self.assertNotIn("card", admin.request("/patients")[1][0])
        status, with_cpf = admin.request(
            "/patients",
            "POST",
            dict(patient, name="Pessoa Sintética", cpf="529.982.247-25"),
        )
        self.assertEqual(status, 201, with_cpf)
        self.assertTrue(with_cpf["repeatedPhone"])
        self.assertEqual(
            admin.request("/patients", "POST", dict(patient, cpf="52998224725"))[0], 409
        )
        minor = dict(
            patient, name="Menor Sintético", ageGroup="minor", dateOfBirth="2020-01-04"
        )
        self.assertEqual(admin.request("/patients", "POST", minor)[0], 400)
        status, draft = admin.request("/patients", "POST", dict(minor, state="draft"))
        self.assertEqual(status, 201, draft)
        minor_route = f"/patients/{draft['id']}"
        self.assertEqual(
            admin.request(
                minor_route + "/responsibles",
                "POST",
                {
                    "name": "Responsável Sintético",
                    "relation": "responsável",
                    "phone": "11987654322",
                    "legal": True,
                    "primaryContact": True,
                    "active": True,
                },
            )[0],
            201,
        )
        self.assertEqual(admin.request(minor_route, "PUT", minor)[0], 200)
        self.assertEqual(
            admin.request(route + "/notes", "POST", {"body": "Retorno agendado."})[0],
            201,
        )
        self.assertEqual(
            admin.request(route + "/notes")[1][0]["body"], "Retorno agendado."
        )
        self.check_privacy(admin, other_clinic, patient_id, with_cpf["id"])
        self.configure_prices(
            admin, unit_id, dentist_id, plan_id, procedure_id, patient_id
        )

    def check_privacy(self, admin, other_clinic, patient_id, unrelated):
        api = "/privacy/requests"
        self.assertEqual(
            admin.request(
                api,
                "POST",
                {
                    "kind": "access",
                    "patientIds": [patient_id, unrelated],
                },
            )[0],
            400,
        )
        status, case = admin.request(
            api, "POST", {"kind": "access", "patientIds": [patient_id]}
        )
        self.assertEqual(status, 201, case)
        route = api + "/" + case["id"]
        self.assertEqual(admin.request(route + "/export", "POST")[0], 409)
        self.assertEqual(
            admin.request(route + "/verify", "POST", {"identityVerified": True})[0], 204
        )
        self.assertEqual(admin.request(route + "/export", "POST")[0], 200)
        self.assertEqual(other_clinic.request(route + "/download", "POST")[0], 403)
        status, download = admin.request(route + "/download", "POST")
        self.assertEqual(status, 200, download)
        self.assertEqual(
            [subject["patientId"] for subject in download["subjects"]], [patient_id]
        )
        self.assertEqual(admin.request(route + "/download", "POST")[0], 404)
        self.assertEqual(
            admin.request(
                route + "/resolve", "POST", {"resolution": "Acesso entregue"}
            )[0],
            204,
        )

    def configure_prices(
        self, admin, unit_id, dentist_id, plan_id, procedure_id, patient_id
    ):
        context = {
            "patientId": patient_id,
            "dentistId": dentist_id,
            "unitId": unit_id,
            "procedureId": procedure_id,
        }
        status, base = admin.request("/quotes", "POST", dict(context, mode="private"))
        self.assertEqual(status, 200, base)
        self.assertEqual(base["amount"], 150)
        self.assertEqual(
            admin.request("/quotes", "POST", dict(context, mode="insurance"))[0], 409
        )
        table = {
            "name": "Tabela particular",
            "scope": "unit",
            "unitId": unit_id,
            "active": True,
        }
        status, private = admin.request("/price-tables", "POST", table)
        self.assertEqual(status, 201, private)
        status, duplicate = admin.request(
            "/price-tables", "POST", dict(table, name="Outra tabela")
        )
        self.assertEqual(status, 201, duplicate)
        price = {"amount": 130, "duration": 45, "active": True}
        self.assertEqual(
            admin.request(
                f"/price-tables/{private['id']}/lines/{procedure_id}", "PUT", price
            )[0],
            204,
        )
        self.assertEqual(
            admin.request(
                f"/price-tables/{duplicate['id']}/lines/{procedure_id}", "PUT", price
            )[0],
            409,
        )
        status, coverage = admin.request(
            "/price-tables",
            "POST",
            {
                "name": "Tabela do plano",
                "scope": "insurance",
                "planId": plan_id,
                "active": True,
            },
        )
        self.assertEqual(status, 201, coverage)
        self.assertEqual(
            admin.request(
                f"/price-tables/{coverage['id']}/lines/{procedure_id}",
                "PUT",
                {"amount": 0, "active": True},
            )[0],
            204,
        )
        private_quote = admin.request("/quotes", "POST", dict(context, mode="private"))[
            1
        ]
        self.assertEqual(
            (private_quote["amount"], private_quote["duration"]), (130, 45)
        )
        plan_quote = admin.request("/quotes", "POST", dict(context, mode="insurance"))[
            1
        ]
        self.assertEqual(
            (plan_quote["amount"], plan_quote["duration"], plan_quote["source"]),
            (0, 30, "insurance"),
        )
        self.check_availability(admin, context)

    def check_availability(self, admin, context):
        today = datetime.date.today()
        date = today + datetime.timedelta(days=7 + (7 - today.weekday()) % 7)
        request = {"context": dict(context, mode="private"), "day": date.isoformat()}
        status, response = admin.request("/availability", "POST", request)
        self.assertEqual(status, 200, response)
        first = response["slots"][0]
        status, block = admin.request(
            "/schedule-blocks",
            "POST",
            {
                "dentistId": context["dentistId"],
                "unitId": context["unitId"],
                "start": first["start"],
                "end": first["end"],
                "reason": "Indisponibilidade de teste",
            },
        )
        self.assertEqual(status, 201, block)
        blocked = admin.request("/availability", "POST", request)[1]["slots"]
        self.assertNotIn(first, blocked)
        self.assertEqual(
            admin.request(f"/schedule-blocks/{block['id']}", "DELETE")[0], 204
        )
        self.assertIn(
            first, admin.request("/availability", "POST", request)[1]["slots"]
        )
        self.book_once(admin, request["context"], first, response["quote"])

    def book_once(self, admin, context, slot, quote):
        body = {
            "context": context,
            "start": slot["start"],
            "quoteKey": "invalid",
            "source": "phone",
        }
        status, changed = admin.request("/appointments", "POST", body)
        self.assertEqual(status, 409, changed)
        self.assertEqual(changed["code"], "quote_changed")
        body["quoteKey"] = quote["key"]
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
            responses = list(
                executor.map(
                    lambda _: admin.request("/appointments", "POST", body), range(2)
                )
            )
        self.assertEqual(
            sorted(status for status, _ in responses), [201, 409], responses
        )
        saved = next(payload for status, payload in responses if status == 201)
        conflict = next(payload for status, payload in responses if status == 409)
        self.assertEqual(conflict["code"], "slot_unavailable")
        self.assertTrue(conflict["alternatives"])
        self.assertEqual(saved["amount"], quote["amount"])
        self.assertEqual(saved["duration"], quote["duration"])
        self.assertEqual(
            admin.request(f"/appointments/{saved['id']}")[1]["source"], "phone"
        )
        self.exercise_lifecycle(admin, body, saved, conflict["alternatives"])

    def exercise_lifecycle(self, admin, booking, saved, alternatives):
        route = f"/appointments/{saved['id']}"
        self.assertEqual(
            admin.request(route + "/status", "POST", {"action": "confirm"})[1][
                "status"
            ],
            "confirmed",
        )
        self.assertEqual(
            admin.request(route + "/status", "POST", {"action": "absent"})[0], 409
        )
        self.assertEqual(
            admin.request(route + "/status", "POST", {"action": "cancel"})[0], 400
        )
        alternate = alternatives[0]["start"]
        status, _ = admin.request(
            "/appointments", "POST", dict(booking, start=alternate)
        )
        self.assertEqual(status, 201)
        self.assertEqual(
            admin.request(route, "PUT", dict(booking, start=alternate))[0], 409
        )
        self.assertEqual(admin.request(route)[1]["start"], saved["start"])
        another = next(
            item["start"]
            for item in alternatives
            if item["start"] >= alternatives[0]["end"]
        )
        status, rescheduled = admin.request(route, "PUT", dict(booking, start=another))
        self.assertEqual(status, 200, rescheduled)
        self.assertEqual(rescheduled["amount"], saved["amount"])
        self.assertEqual(rescheduled["status"], "scheduled")
        status, history = admin.request(route + "/history")
        self.assertEqual(status, 200, history)
        self.assertEqual(
            [entry["action"] for entry in history],
            ["created", "confirm", "rescheduled"],
        )
        self.assertEqual(history[-1]["previousStatus"], "confirmed")
        self.assertEqual(
            admin.request(
                route + "/status",
                "POST",
                {
                    "action": "cancel",
                    "reason": "Cancelamento de teste",
                },
            )[1]["status"],
            "cancelled",
        )
        self.assertEqual(
            admin.request(
                route + "/status",
                "POST",
                {
                    "action": "restore",
                    "reason": "Correção de teste",
                },
            )[1]["status"],
            "scheduled",
        )

        status, dashboard = admin.request("/dashboard/summary")
        self.assertEqual(status, 200, dashboard)
        self.assertGreaterEqual(dashboard["metrics"]["patients"], 2)
        self.assertTrue(dashboard["setup"]["unitHours"])
        notifications = admin.request("/notifications")[1]
        self.assertTrue(
            any(item["appointmentId"] == saved["id"] for item in notifications)
        )
        first = notifications[0]["id"]
        self.assertEqual(admin.request(f"/notifications/{first}/read", "PUT")[0], 204)
        self.assertIsNotNone(admin.request("/notifications")[1][0]["readAt"])


def load_tests(loader, tests, pattern):
    tests.addTests(loader.loadTestsFromModule(contract_access))
    tests.addTests(loader.loadTestsFromModule(contract_boundaries))
    tests.addTests(loader.loadTestsFromModule(contract_decisions))
    tests.addTests(loader.loadTestsFromModule(contract_clinic))
    tests.addTests(loader.loadTestsFromModule(contract_identity))
    tests.addTests(loader.loadTestsFromModule(contract_operation))
    tests.addTests(loader.loadTestsFromModule(contract_phone_lines))
    tests.addTests(loader.loadTestsFromModule(contract_pilot))
    tests.addTests(loader.loadTestsFromModule(contract_billing_notices))
    tests.addTests(loader.loadTestsFromModule(contract_release))
    tests.addTests(loader.loadTestsFromModule(contract_site_domains))
    tests.addTests(loader.loadTestsFromModule(contract_domain_quotes))
    tests.addTests(loader.loadTestsFromModule(contract_domain_exits))
    tests.addTests(loader.loadTestsFromModule(contract_schedule))
    return reverse_suite(tests) if os.environ.get("MODO_HTTP_REVERSE") == "1" else tests


def reverse_suite(suite):
    return unittest.TestSuite(
        reverse_suite(test) if isinstance(test, unittest.TestSuite) else test
        for test in reversed(list(suite))
    )


class WhatsAppPreferencesContract(unittest.TestCase):
    def test_V2_56_quotes_are_unavailable_when_live_twilio_is_disabled(self):
        fixture = contract_clinic.ClinicFixture()
        admin, _, _ = fixture.actor_client(
            "admin", clinic_id="10000000-0000-4000-8000-000000000002"
        )
        self.assertEqual(
            admin.request("/clinic/whatsapp/production-lines/quote?area=16")[0],
            404,
        )

    def test_V2_54_only_clinic_admin_can_read_or_update_preferences(self):
        clinic = contract_clinic.ClinicFixture()
        outsider = contract_clinic.ClinicFixture()
        receptionist, _, _ = clinic.actor_client("reception")
        path = "/clinic/whatsapp/preferences"
        self.assertEqual(receptionist.request(path)[0], 403)
        self.assertEqual(
            receptionist.request(path, "PUT", {"disabledKinds": []})[0], 403
        )
        for disabled in (None, ["receipt", "receipt"], ["invalid"]):
            self.assertEqual(
                clinic.client.request(path, "PUT", {"disabledKinds": disabled})[0], 400
            )
        settings = {"disabledKinds": ["receipt", "reminder"]}
        self.assertEqual(clinic.client.request(path, "PUT", settings), (200, settings))
        self.assertEqual(clinic.client.request(path), (200, settings))
        self.assertEqual(outsider.client.request(path), (200, {"disabledKinds": []}))
        self.assertEqual(
            outsider.client.request("/clinic/whatsapp/production-lines/quote?area=16")[
                0
            ],
            404,
        )


if __name__ == "__main__":
    result = unittest.main(exit=False).result
    if result.skipped or result.testsRun == 0:
        print(
            "A suíte de contrato exige execução de todos os casos selecionados.",
            file=sys.stderr,
        )
        raise SystemExit(1)
    raise SystemExit(0 if result.wasSuccessful() else 1)
