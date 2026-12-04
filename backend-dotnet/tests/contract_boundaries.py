"""Registry, working-hours, and governance boundaries of the clinical pilot."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
import threading
import unittest
from urllib.parse import urlencode
from uuid import uuid4

from contract_clinic import ClinicFixture
from http_support import Client
from stack_sql import postgres


class ClinicBoundaryContract(unittest.TestCase):
    def test_EQ_02_clinic_settings_write_preserves_tenant_scope_and_zone(self):
        f = ClinicFixture()
        other = ClinicFixture()
        body = {
            "name": "Clínica em Manaus",
            "timeZone": "America/Manaus",
            "slotMinutes": 45,
            "bufferBefore": 10,
            "bufferAfter": 5,
        }
        status, result = f.client.request("/clinic/settings", "PUT", body)
        self.assertEqual(status, 200, result)
        self.assertEqual({field: result[field] for field in body}, body)
        self.assertEqual(f.client.request("/clinic/settings"), (200, result))
        self.assertEqual(
            other.client.request("/clinic/settings")[1]["timeZone"], "America/Sao_Paulo"
        )

    def test_EQ_05_unit_inactivation_keeps_its_calendar_and_prevents_new_quotes(self):
        f = ClinicFixture()
        path = f"/units/{f.unit}"
        calendar = f.client.request(path + "/hours")
        self.assertEqual(calendar[0], 200)
        body = {
            "code": "QA",
            "name": "Unidade QA",
            "address": "Rua A",
            "city": "São Paulo",
            "uf": "SP",
            "active": False,
        }
        self.assertEqual(f.client.request(path, "PUT", body)[0], 204)
        self.assertEqual(f.client.request(path + "/hours"), calendar)
        self.assertFalse(f.client.request("/units")[1][0]["active"])
        status, error = f.client.request("/quotes", "POST", f.context())
        self.assertEqual((status, error["code"]), (400, "invalid_assignment"))

    def test_PA_08_guardian_contact_can_be_replaced_without_creating_another_record(
        self,
    ):
        f = ClinicFixture()
        route = f"/patients/{f.patient}/responsibles"
        body = {
            "name": "Responsável QA",
            "relation": "representante",
            "phone": "11922223333",
            "legal": True,
            "primaryContact": True,
            "active": True,
        }
        status, original = f.client.request(route, "POST", body)
        self.assertEqual(status, 201, original)
        update = dict(body, phone=None, email="responsavel@example.test")
        status, changed = f.client.request(f"{route}/{original['id']}", "PUT", update)
        self.assertEqual((status, changed), (200, original))
        status, listing = f.client.request(route)
        self.assertEqual(status, 200)
        self.assertEqual(
            [(item["id"], item["email"], item["phone"]) for item in listing],
            [(original["id"], update["email"], None)],
        )

    def test_PC_09_procedure_edit_is_reflected_in_the_next_quote(self):
        f = ClinicFixture()
        body = {
            "name": "Consulta QA",
            "code": "QA",
            "duration": 45,
            "basePrice": 99.95,
            "active": True,
        }
        self.assertEqual(
            f.client.request(f"/procedures/{f.procedure}", "PUT", body)[0], 204
        )
        status, quote = f.client.request("/quotes", "POST", f.context())
        self.assertEqual(status, 200, quote)
        self.assertEqual((quote["amount"], quote["duration"]), (99.95, 45))

    def test_AG_05_rejects_a_listing_period_longer_than_ninety_three_days(self):
        f = ClinicFixture()
        day = date(2026, 1, 1)

        def query(span):
            return "/appointments?" + urlencode(
                {
                    "from": "2026-01-01T00:00:00Z",
                    "until": (day + timedelta(days=span)).isoformat() + "T00:00:00Z",
                }
            )

        self.assertEqual(f.client.request(query(93)), (200, []))
        status, error = f.client.request(query(94))
        self.assertEqual((status, error["code"]), (400, "invalid_period"))

    def test_ID_03_simultaneous_invitations_respect_login_limit(self):
        f = ClinicFixture()
        postgres(
            f"UPDATE odonto.subscriptions SET plan='solo' WHERE clinic_id='{f.clinic}';"
        )
        barrier = threading.Barrier(2, timeout=5)

        def invite():
            caller = Client()
            caller.session_token = f.client.session_token
            barrier.wait()
            return caller.request(
                "/clinic/users/invite",
                "POST",
                {
                    "role": "reception",
                    "name": "Recepção QA",
                    "email": f"convite-{uuid4().hex}@example.test",
                },
            )

        with ThreadPoolExecutor(max_workers=2) as pool:
            pending = [pool.submit(invite), pool.submit(invite)]
            responses = [result.result() for result in pending]
        self.assertEqual(
            sorted(status for status, _ in responses), [201, 409], responses
        )
        rejected = next(body for status, body in responses if status == 409)
        self.assertEqual(rejected["code"], "plan_limit")
        users = f.client.request("/clinic/users")[1]
        self.assertEqual(sum(user["active"] for user in users), 2)
        self.assertEqual(sum(user["role"] == "reception" for user in users), 1)

    def test_EQ_12_admin_edits_specialty_and_clinic_can_read_it(self):
        f = ClinicFixture()
        status, specialty = f.client.request(
            "/specialties", "POST", {"name": "Especialidade QA", "active": True}
        )
        self.assertEqual(status, 201, specialty)
        name = "Especialidade atualizada"
        self.assertEqual(
            f.client.request(
                f"/specialties/{specialty['id']}", "PUT", {"name": name, "active": True}
            )[0],
            204,
        )
        reception, _, _ = f.actor_client("reception")
        status, records = reception.request("/specialties")
        self.assertEqual(status, 200)
        self.assertEqual(
            [item["id"] for item in records if item["name"] == name], [specialty["id"]]
        )

    def test_PC_08_admin_edits_insurance_plan_and_reception_can_read_it(self):
        f = ClinicFixture()
        status, insurer = f.client.request(
            "/insurers", "POST", {"name": "Operadora QA", "active": True}
        )
        self.assertEqual(status, 201, insurer)
        body = {"name": "Plano QA", "insurerId": insurer["id"], "active": True}
        status, plan = f.client.request("/insurance-plans", "POST", body)
        self.assertEqual(status, 201, plan)
        body["name"] = "Plano atualizado"
        self.assertEqual(
            f.client.request(f"/insurance-plans/{plan['id']}", "PUT", body)[0], 204
        )
        reception, _, _ = f.actor_client("reception")
        status, insurers = reception.request("/insurers")
        self.assertEqual(status, 200)
        self.assertEqual([item["id"] for item in insurers], [insurer["id"]])
        status, plans = reception.request("/insurance-plans")
        self.assertEqual(status, 200)
        self.assertEqual(
            [(item["id"], item["name"]) for item in plans], [(plan["id"], body["name"])]
        )

    def test_PC_13_dentists_only_read_their_active_price_tables(self):
        f = ClinicFixture()
        body = {
            "name": "Tabela QA",
            "scope": "dentist",
            "dentistId": f.dentist,
            "active": True,
        }
        status, table = f.client.request("/price-tables", "POST", body)
        self.assertEqual(status, 201, table)
        path = f"/price-tables/{table['id']}"
        self.assertEqual(
            f.client.request(
                path + f"/lines/{f.procedure}",
                "PUT",
                {"amount": 75, "duration": 30, "active": True},
            )[0],
            204,
        )
        owner, _, _ = f.actor_client("dentist", f.dentist)
        outsider, _, _ = f.actor_client("dentist", f.other_dentist)
        self.assertEqual(
            [item["id"] for item in owner.request("/price-tables")[1]], [table["id"]]
        )
        self.assertEqual(outsider.request("/price-tables"), (200, []))
        self.assertEqual(outsider.request(path + "/lines")[0], 404)
        self.assertEqual(owner.request(path + "/lines")[1][0]["amount"], 75)
        self.assertEqual(
            f.client.request(path, "PUT", dict(body, active=False))[0], 204
        )
        self.assertEqual(owner.request(path + "/lines")[0], 404)
        self.assertEqual(f.client.request(path + "/lines")[1][0]["amount"], 75)

    def test_ID_05_last_administrator_is_retained_and_revocation_applies_to_staff(self):
        f = ClinicFixture()
        client = f.client
        postgres(f"""
            UPDATE odonto.users SET password_hash = (
                SELECT password_hash FROM odonto.users WHERE email='recepcao@clinica.example.test'
            ) WHERE id='{f.actor}';
        """)
        status, error = client.request(
            f"/clinic/users/{f.actor}/active", "PUT", {"value": False}
        )
        self.assertEqual((status, error["code"]), (409, "last_admin"))
        self.assertEqual(client.request("/auth/me")[0], 200)
        staff, actor, _ = f.actor_client("reception")
        route = f"/clinic/users/{actor}/active"
        self.assertEqual(staff.request("/auth/me")[0], 200)
        self.assertEqual(client.request(route, "PUT", {"value": False})[0], 204)
        self.assertEqual(staff.request("/auth/me")[0], 401)
        users = client.request("/clinic/users")[1]
        self.assertFalse(next(item for item in users if item["id"] == actor)["active"])

    def test_CL_01_same_cro_and_state_cannot_race_into_two_registrations(self):
        f = ClinicFixture()
        barrier = threading.Barrier(2, timeout=5)

        def register(lettercase):
            caller = Client()
            caller.session_token = f.client.session_token
            barrier.wait()
            return caller.request(
                "/dentists",
                "POST",
                {
                    "name": "Registro disputado",
                    "cro": lettercase,
                    "croUf": "sp",
                    "state": "draft",
                },
            )

        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(register, ("0003-a", "0003-A")))
        self.assertEqual(
            sorted(status for status, _ in responses), [201, 409], responses
        )
        status, items = f.client.request("/dentists")
        self.assertEqual(status, 200)
        self.assertEqual(
            [item["cro"] for item in items if item["name"] == "Registro disputado"],
            ["0003-A"],
        )
        self.assertEqual(
            f.client.request(
                "/dentists",
                "POST",
                {
                    "name": "Registro de outra UF",
                    "cro": "0003-A",
                    "croUf": "RJ",
                },
            )[0],
            201,
        )

    def test_PA_10_note_addendum_obeys_ownership_and_preserves_original(self):
        f = ClinicFixture()
        admin = f.client
        dentist, _, _ = f.actor_client("dentist", dentist_id=f.dentist)
        other, _, _ = f.actor_client("dentist", dentist_id=f.other_dentist)
        notes = f"/patients/{f.patient}/notes"
        status, original = dentist.request(notes, "POST", {"body": "Nota original"})
        self.assertEqual(status, 201, original)
        body = {"body": "Adendo", "parentId": original["id"]}
        self.assertEqual(other.request(notes, "POST", body)[0], 404)
        reception, actor, _ = f.actor_client("reception")
        self.assertEqual(
            admin.request(
                f"/clinic/users/{actor}/notes-access", "PUT", {"value": True}
            )[0],
            204,
        )
        self.assertEqual(reception.request(notes, "POST", body)[0], 403)
        self.assertEqual(dentist.request(notes, "POST", body)[0], 201)
        notes_status, records = admin.request(notes)
        self.assertEqual(notes_status, 200)
        self.assertEqual(
            sorted((item["body"], item["parentId"] or "") for item in records),
            [("Adendo", original["id"]), ("Nota original", "")],
        )

    def test_GV_11_grant_at_expiry_refuses_access_without_a_diagnostics_event(self):
        f = ClinicFixture()
        operator, _, email = f.actor_client("operator")
        status, grant = f.client.request(
            "/clinic/support-grants",
            "POST",
            {
                "operatorEmail": email,
                "ticket": "EXP-QA",
                "purpose": "Concessão temporária",
                "minutes": 1,
            },
        )
        self.assertEqual(status, 201, grant)
        identifier = grant["id"]
        status, list_grants = f.client.request("/clinic/support-grants")
        self.assertEqual(status, 200)
        self.assertEqual([item["id"] for item in list_grants], [identifier])
        postgres(
            f"UPDATE odonto.support_grants SET expires_at=now() WHERE id='{identifier}';"
        )
        path = f"/operations/support/{f.clinic}/diagnostics"
        self.assertEqual(operator.request(path)[0], 404)
        actions = {
            event["action"]
            for event in f.client.request("/clinic/audit")[1]
            if event["objectId"] == identifier
        }
        self.assertEqual(actions, {"support.granted"})

    def test_GV_03_refuses_more_than_thirty_subject_records_before_writing(self):
        f = ClinicFixture()
        status, error = f.client.request(
            "/privacy/requests",
            "POST",
            {
                "kind": "access",
                "patientIds": [str(uuid4()) for _ in range(31)],
            },
        )
        self.assertEqual((status, error["code"]), (400, "invalid_privacy_request"))
        self.assertEqual(f.client.request("/privacy/requests"), (200, []))

    def test_AT_02_repeated_confirmation_audits_one_transition_after_race(self):
        f = ClinicFixture()
        status, availability = f.client.request(
            "/availability",
            "POST",
            {
                "context": f.context(),
                "day": f.day.isoformat(),
            },
        )
        self.assertEqual(status, 200, availability)
        status, visit = f.client.request(
            "/appointments",
            "POST",
            {
                "context": f.context(),
                "start": availability["slots"][0]["start"],
                "quoteKey": availability["quote"]["key"],
            },
        )
        self.assertEqual(status, 201, visit)
        path = f"/appointments/{visit['id']}"
        barrier = threading.Barrier(2, timeout=5)

        def confirm():
            client = Client()
            client.session_token = f.client.session_token
            barrier.wait()
            return client.request(path + "/status", "POST", {"action": "confirm"})

        with ThreadPoolExecutor(max_workers=2) as pool:
            first = pool.submit(confirm)
            second = pool.submit(confirm)
            both = (first.result(), second.result())
        self.assertEqual(
            [(status, item["status"]) for status, item in both],
            [(200, "confirmed"), (200, "confirmed")],
        )
        history_status, history = f.client.request(path + "/history")
        self.assertEqual(history_status, 200)
        self.assertEqual(
            [(event["action"], event["status"]) for event in history],
            [("created", "scheduled"), ("confirm", "confirmed")],
        )


def weekday_case(day, opens, closes, status, code):
    def exercise(self):
        f = ClinicFixture()
        path = f"/units/{f.unit}/hours"
        before = f.client.request(path)
        self.assertEqual(before[0], 200)
        observed, result = f.client.request(
            f"{path}/{day}", "PUT", {"opens": opens, "closes": closes}
        )
        self.assertEqual(observed, status, result)
        after = f.client.request(path)
        if code:
            self.assertEqual(result["code"], code)
            self.assertEqual(after, before)
        else:
            self.assertEqual(after[0], 200)
            self.assertIn(
                {"weekday": day, "opens": opens, "closes": closes}, after[1]["weekly"]
            )

    return exercise


for label, day, opens, closes, status, code in (
    ("whole_day", 1, 0, 1440, 204, None),
    ("single_minute", 7, 1439, 1440, 204, None),
    ("closed", 1, None, None, 204, None),
    ("weekday_zero", 0, 480, 600, 400, "invalid_weekday"),
    ("weekday_eight", 8, 480, 600, 400, "invalid_weekday"),
    ("unpaired_open", 1, 480, None, 400, "invalid_hours"),
    ("unpaired_close", 1, None, 720, 400, "invalid_hours"),
    ("negative_open", 1, -1, 180, 400, "invalid_hours"),
    ("starts_at_end_of_day", 1, 1440, 1440, 400, "invalid_hours"),
    ("ends_after_midnight", 1, 480, 1441, 400, "invalid_hours"),
    ("empty_interval", 1, 720, 720, 400, "invalid_hours"),
    ("backward_interval", 1, 720, 480, 400, "invalid_hours"),
):
    setattr(
        ClinicBoundaryContract,
        f"test_EQ_07_{label}",
        weekday_case(day, opens, closes, status, code),
    )
