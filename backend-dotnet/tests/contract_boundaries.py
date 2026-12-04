"""Registry, working-hours, and governance boundaries of the clinical pilot."""

from concurrent.futures import ThreadPoolExecutor
import threading
import unittest
from uuid import uuid4

from contract_clinic import ClinicFixture
from http_support import Client
from stack_sql import postgres


class ClinicBoundaryContract(unittest.TestCase):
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
