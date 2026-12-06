"""Scenarios for a synthetic clinic with a small, isolated schedule."""

from datetime import date, timedelta
import concurrent.futures
import hashlib
import json
import threading
import unittest
from urllib.parse import urlencode
from uuid import UUID, uuid4

from http_support import Client
from stack_sql import postgres


class ClinicFixture:
    def __init__(self, clinic_id=None):
        (
            self.clinic,
            self.unit,
            self.dentist,
            self.other_dentist,
            self.patient,
            self.procedure,
        ) = (str(uuid4()) for _ in range(6))
        if clinic_id is not None:
            self.clinic = str(UUID(clinic_id))
        self.day = date.today() + timedelta(days=14)
        weekday = self.day.isoweekday()
        self.client = Client()
        actor = uuid4()
        self.actor = str(actor)
        token = uuid4().hex.upper() + uuid4().hex.upper()
        digest = hashlib.sha256(token.encode()).hexdigest().upper()
        self.client.session_token = token
        postgres(f"""
            BEGIN;
            INSERT INTO odonto.clinics (id,slug,name)
                VALUES ('{self.clinic}','{self.clinic}','Clínica de teste') ON CONFLICT (id) DO NOTHING;
            INSERT INTO odonto.subscriptions (clinic_id,plan) VALUES ('{self.clinic}','clinic')
                ON CONFLICT (clinic_id) DO NOTHING;
            INSERT INTO odonto.users (id,clinic_id,email,display_name,role)
                VALUES ('{actor}','{self.clinic}','qa-{actor}@example.test','Admin QA','admin');
            INSERT INTO odonto.sessions (token_hash,user_id,expires_at)
                VALUES ('{digest}','{actor}',now()+interval '1 hour');
            INSERT INTO odonto.units (id,clinic_id,code,name,address,city,uf,active)
                VALUES ('{self.unit}','{self.clinic}','QA','Unidade QA','Rua A','São Paulo','SP',true);
            INSERT INTO odonto.unit_hours (clinic_id,unit_id,weekday,opens,closes)
                VALUES ('{self.clinic}','{self.unit}',{weekday},480,720);
            INSERT INTO odonto.dentists (id,clinic_id,name,cro,cro_uf,state)
                VALUES ('{self.dentist}','{self.clinic}','Dentista A','001','SP','active'),
                       ('{self.other_dentist}','{self.clinic}','Dentista B','002','SP','active');
            INSERT INTO odonto.dentist_units (clinic_id,dentist_id,unit_id)
                VALUES ('{self.clinic}','{self.dentist}','{self.unit}'),
                       ('{self.clinic}','{self.other_dentist}','{self.unit}');
            INSERT INTO odonto.dentist_hours (clinic_id,dentist_id,unit_id,weekday,opens,closes,step)
                VALUES ('{self.clinic}','{self.dentist}','{self.unit}',{weekday},480,720,30);
            INSERT INTO odonto.patients (id,clinic_id,dentist_id,name,age_group,phone,whatsapp,state)
                VALUES ('{self.patient}','{self.clinic}','{self.dentist}','Paciente QA',
                        'adult','11911112222',false,'active');
            INSERT INTO odonto.procedures
                (id,clinic_id,code,name,duration,base_price,buffer_before,buffer_after,active)
                VALUES ('{self.procedure}','{self.clinic}','QA','Consulta QA',30,100,0,0,true);
            COMMIT;
        """)

    def context(self, **changes):
        return {
            "unitId": self.unit,
            "dentistId": self.dentist,
            "patientId": self.patient,
            "procedureId": self.procedure,
            "mode": "private",
            **changes,
        }

    def availability(self):
        return self.client.request(
            "/availability",
            "POST",
            {"context": self.context(), "day": self.day.isoformat()},
        )

    def actor_client(self, role, dentist_id=None, *, clinic_id=None):
        self.assert_valid_actor(role, dentist_id)
        actor_id = str(uuid4())
        email = f"{role}-{actor_id}@example.test"
        token = uuid4().hex.upper() + uuid4().hex.upper()
        digest = hashlib.sha256(token.encode()).hexdigest().upper()
        clinic = "NULL" if role == "operator" else f"'{clinic_id or self.clinic}'"
        dentist = "NULL" if dentist_id is None else f"'{dentist_id}'"
        postgres(f"""
            BEGIN;
            INSERT INTO odonto.users (id,clinic_id,dentist_id,email,display_name,role)
                VALUES ('{actor_id}',{clinic},{dentist},'{email}','Operador QA','{role}');
            INSERT INTO odonto.sessions (token_hash,user_id,expires_at)
                VALUES ('{digest}','{actor_id}',now()+interval '1 hour');
            COMMIT;
        """)
        client = Client()
        client.session_token = token
        return client, actor_id, email

    def assert_valid_actor(self, role, dentist_id):
        if role not in {"operator", "admin", "reception", "dentist"}:
            raise ValueError("Unknown fixture role")
        if (role == "dentist") != (dentist_id in (self.dentist, self.other_dentist)):
            raise ValueError("Fixture must link a dentist in this clinic")


class ClinicRulesContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.clinic = ClinicFixture()

    def test_ASVS_04_rejects_oversized_json_before_persisting_a_patient(self):
        f = self.clinic
        name = f"Limite de corpo {uuid4().hex}"
        body = {"name": name, "dentistId": f.dentist, "padding": ""}
        padding = 256 * 1024 - len(json.dumps(body).encode())
        rejected = dict(body, padding="x" * (padding + 1))
        self.assertEqual(f.client.request("/patients", "POST", rejected)[0], 413)
        query = f"SELECT count(*) FROM odonto.patients WHERE clinic_id='{f.clinic}' AND name='{name}';"
        self.assertEqual(postgres(query), "0")
        accepted = dict(body, padding="x" * padding)
        self.assertEqual(f.client.request("/patients", "POST", accepted)[0], 201)
        self.assertEqual(postgres(query), "1")

    def test_CL_03_simultaneous_duplicate_cpf_only_creates_one_patient(self):
        f = self.clinic
        name = f"Cadastro simultâneo {uuid4().hex}"
        body = {"name": name, "dentistId": f.dentist, "cpf": "529.982.247-25"}
        barrier = threading.Barrier(2, timeout=5)

        def create():
            client = Client()
            client.session_token = f.client.session_token
            barrier.wait()
            return client.request("/patients", "POST", body)

        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
            results = [executor.submit(create), executor.submit(create)]
            responses = [result.result() for result in results]
        self.assertEqual(
            sorted(status for status, _ in responses), [201, 409], responses
        )
        saved = next(item for status, item in responses if status == 201)
        status, records = f.client.request("/patients/search", "POST", {"search": name})
        self.assertEqual(status, 200)
        self.assertEqual([item["id"] for item in records], [saved["id"]])
        other = dict(
            body, name=f"Outro profissional {uuid4().hex}", dentistId=f.other_dentist
        )
        self.assertEqual(f.client.request("/patients", "POST", other)[0], 201)

    def test_CL_03_shared_phone_flags_duplicate_only_within_dentist(self):
        f = self.clinic
        body = {
            "name": "Telefone compartilhado",
            "phone": "11911112222",
            "dentistId": f.dentist,
        }
        first, duplicate = f.client.request("/patients", "POST", body)
        second, separate = f.client.request(
            "/patients", "POST", dict(body, dentistId=f.other_dentist)
        )
        self.assertEqual((first, second), (201, 201))
        self.assertTrue(duplicate["repeatedPhone"])
        self.assertFalse(separate["repeatedPhone"])

    def test_CL_07_reconfirm_mutated_quote_and_freeze_existing_booking(self):
        f = ClinicFixture()
        client = f.client
        _, availability = f.availability()
        first = availability["slots"][0]
        quote = availability["quote"]
        book = {
            "context": f.context(),
            "start": first["start"],
            "quoteKey": quote["key"],
        }
        status, table = client.request(
            "/price-tables",
            "POST",
            {"name": "Tabela QA", "scope": "clinic", "active": True},
        )
        self.assertEqual(status, 201, table)
        line = f"/price-tables/{table['id']}/lines/{f.procedure}"
        self.assertEqual(
            client.request(line, "PUT", {"amount": 75, "duration": 45, "active": True})[
                0
            ],
            204,
        )
        status, change = client.request("/appointments", "POST", book)
        self.assertEqual((status, change["code"]), (409, "quote_changed"))
        new_quote = change["quote"]
        self.assertEqual((new_quote["amount"], new_quote["duration"]), (75, 45))
        status, saved = client.request(
            "/appointments", "POST", dict(book, quoteKey=new_quote["key"])
        )
        self.assertEqual(status, 201, saved)
        self.assertEqual(
            client.request(
                line, "PUT", {"amount": 125, "duration": 60, "active": True}
            )[0],
            204,
        )
        path = f"/appointments/{saved['id']}"
        status, current = client.request(path)
        self.assertEqual(status, 200)
        self.assertEqual((current["amount"], current["duration"]), (75, 45))
        day = f.day.isoformat()
        query = urlencode({"from": day + "T00:00:00Z", "until": day + "T23:59:59Z"})
        self.assertEqual(
            [item["id"] for item in client.request("/appointments?" + query)[1]],
            [saved["id"]],
        )

    def test_AG_01_closed_date_overrides_weekly_hours(self):
        f = ClinicFixture()
        status, original = f.availability()
        self.assertEqual(status, 200)
        self.assertEqual(len(original["slots"]), 8)
        path = f"/units/{f.unit}/exceptions/{f.day.isoformat()}"
        self.assertEqual(
            f.client.request(path, "PUT", {"opens": None, "closes": None})[0], 204
        )
        self.assertEqual(f.availability()[1]["slots"], [])
        self.assertEqual(f.client.request(path, "DELETE")[0], 204)
        self.assertEqual(f.availability()[1]["slots"], original["slots"])

    def test_GV_07_expired_export_is_unavailable_and_unaudited_as_download(self):
        f = self.clinic
        client = f.client
        status, opened = client.request(
            "/privacy/requests", "POST", {"kind": "access", "patientIds": [f.patient]}
        )
        self.assertEqual(status, 201, opened)
        protocol = opened["id"]
        base = "/privacy/requests/" + protocol
        self.assertEqual(
            client.request(base + "/verify", "POST", {"identityVerified": True})[0], 204
        )
        self.assertEqual(client.request(base + "/export", "POST")[0], 200)
        postgres(
            f"UPDATE odonto.privacy_exports SET expires_at = now() - interval '1 second' "
            f"WHERE request_id='{protocol}';"
        )
        self.assertEqual(client.request(base + "/download", "POST")[0], 404)
        status, audit = client.request("/clinic/audit")
        self.assertEqual(status, 200)
        actions = {entry["action"] for entry in audit if entry["objectId"] == protocol}
        self.assertIn("privacy.export.prepared", actions)
        self.assertNotIn("privacy.export.downloaded", actions)

    def test_EQ_16_dentist_activation_requires_complete_registration_and_unit(self):
        f = ClinicFixture()
        client = f.client
        draft = {"name": "Dentista QA para ativar"}
        status, dentist = client.request("/dentists", "POST", draft)
        self.assertEqual(status, 201, dentist)
        path = "/dentists/" + dentist["id"]
        self.assertEqual(client.request(path)[1]["dentist"]["state"], "draft")
        activation = dict(draft, state="active", cro="1234", croUf="SP")
        for body in (dict(draft, state="active"), activation):
            status, problem = client.request(path, "PUT", body)
            self.assertEqual((status, problem["code"]), (400, "dentist_not_ready"))
        self.assertEqual(client.request(path + "/units/" + f.unit, "PUT", {})[0], 204)
        self.assertEqual(client.request(path, "PUT", activation)[0], 204)
        self.assertEqual(client.request(path)[1]["dentist"]["state"], "active")

    def test_EQ_04_active_unit_capacity_preserves_previous_units(self):
        f = ClinicFixture()
        client = f.client
        body = {
            "code": "QA-2",
            "name": "Segunda unidade",
            "address": "Rua de Teste",
            "city": "São Paulo",
            "uf": "SP",
            "active": True,
        }
        status, added = client.request("/units", "POST", body)
        self.assertEqual(status, 201, added)
        status, problem = client.request(
            "/units", "POST", dict(body, name="Excesso", code="QA-3")
        )
        self.assertEqual((status, problem["code"]), (409, "plan_limit"))
        self.assertEqual(
            {item["id"] for item in client.request("/units")[1] if item["active"]},
            {f.unit, added["id"]},
        )

    def test_PA_09_notes_access_grant_and_revocation_apply_to_existing_session(self):
        f = self.clinic
        reception, actor_id, _ = f.actor_client("reception")
        admin = f.client
        patient_notes = f"/patients/{f.patient}/notes"
        grant = f"/clinic/users/{actor_id}/notes-access"
        self.assertEqual(reception.request(patient_notes)[0], 403)
        self.assertEqual(reception.request(grant, "PUT", {"value": True})[0], 403)
        self.assertEqual(admin.request(grant, "PUT", {"value": True})[0], 204)
        body = {"body": "Registro visível durante a concessão."}
        status, note = reception.request(patient_notes, "POST", body)
        self.assertEqual(status, 201, note)
        self.assertEqual(admin.request(grant, "PUT", {"value": False})[0], 204)
        self.assertEqual(reception.request(patient_notes)[0], 403)
        self.assertEqual(reception.request(patient_notes, "POST", body)[0], 403)
        persisted = admin.request(patient_notes)[1]
        self.assertEqual(
            [item["id"] for item in persisted if item["body"] == body["body"]],
            [note["id"]],
        )

    def test_GV_11_support_is_scoped_and_revocation_applies_to_existing_session(self):
        f = self.clinic
        operator, _, email = f.actor_client("operator")
        another = ClinicFixture()
        path = f"/operations/support/{f.clinic}/diagnostics"
        self.assertEqual(operator.request(path)[0], 404)
        status, granted = f.client.request(
            "/clinic/support-grants",
            "POST",
            {
                "operatorEmail": email,
                "ticket": "QA-123",
                "purpose": "Validar expiração e revogação",
                "minutes": 10,
            },
        )
        self.assertEqual(status, 201, granted)
        status, result = operator.request(path)
        self.assertEqual(status, 200, result)
        self.assertEqual(result["id"], f.clinic)
        self.assertEqual(set(result), {"id", "name", "state", "timeZone", "plan"})
        self.assertEqual(
            operator.request(f"/operations/support/{another.clinic}/diagnostics")[0],
            404,
        )
        self.assertEqual(operator.request(f"/patients/{f.patient}/notes")[0], 403)
        grant_id = granted["id"]
        self.assertEqual(
            f.client.request(f"/clinic/support-grants/{grant_id}/revoke", "POST")[0],
            204,
        )
        self.assertEqual(operator.request(path)[0], 404)


PATIENT_CASES = (
    (
        "adult_without_cpf",
        {"ageGroup": "adult", "state": "active", "phone": "11933334444"},
        201,
        None,
    ),
    (
        "adult_with_email",
        {"ageGroup": "adult", "state": "active", "email": "paciente@example.test"},
        201,
        None,
    ),
    ("minor_can_remain_draft", {"ageGroup": "minor", "state": "draft"}, 201, None),
    (
        "age_unknown_can_remain_draft",
        {"ageGroup": "unknown", "state": "draft"},
        201,
        None,
    ),
    (
        "adult_without_any_contact",
        {"ageGroup": "adult", "state": "active"},
        400,
        "patient_not_ready",
    ),
    (
        "age_unknown_cannot_activate",
        {"ageGroup": "unknown", "state": "active", "phone": "11933334444"},
        400,
        "patient_not_ready",
    ),
    (
        "minor_without_birth_date",
        {"ageGroup": "minor", "state": "active", "phone": "11933334444"},
        400,
        "patient_not_ready",
    ),
    (
        "minor_without_guardian",
        {
            "ageGroup": "minor",
            "state": "active",
            "dateOfBirth": "2020-02-01",
            "phone": "11933334444",
        },
        400,
        "patient_not_ready",
    ),
    (
        "minor_with_adult_birth_date",
        {"ageGroup": "minor", "dateOfBirth": "1990-01-01"},
        400,
        "invalid_birth_date",
    ),
    (
        "adult_with_future_birth_date",
        {"ageGroup": "adult", "dateOfBirth": "2099-01-01"},
        400,
        "invalid_birth_date",
    ),
    (
        "whatsapp_without_phone",
        {"whatsApp": True, "email": "paciente@example.test"},
        400,
        "invalid_patient",
    ),
    ("card_without_plan", {"card": "CARTAO-QA"}, 400, "invalid_patient"),
    ("malformed_cpf", {"cpf": "52998224726"}, 400, "invalid_cpf"),
    ("malformed_phone", {"phone": "12345"}, 400, "invalid_phone"),
    ("unsupported_state", {"state": "deleted"}, 400, "invalid_patient"),
    ("unsupported_age_group", {"ageGroup": "infant"}, 400, "invalid_patient"),
)


def patient_case(changes, expected_status, error):
    def exercise(self):
        f = self.clinic
        name = f"Paciente {uuid4().hex}"
        status, result = f.client.request(
            "/patients", "POST", {"name": name, "dentistId": f.dentist, **changes}
        )
        self.assertEqual(status, expected_status, result)
        if error:
            self.assertEqual(result["code"], error)
        query, records = f.client.request("/patients/search", "POST", {"search": name})
        self.assertEqual(query, 200)
        records = [record for record in records if record["name"] == name]
        if expected_status == 201:
            self.assertEqual(
                [(record["id"], record["state"]) for record in records],
                [(result["id"], changes.get("state", "draft"))],
            )
        else:
            self.assertEqual(records, [])

    return exercise


CATALOG_CASES = (
    ("duration_minimum", {"duration": 1}, 201),
    ("duration_maximum", {"duration": 1440}, 201),
    ("duration_zero", {"duration": 0}, 400),
    ("duration_over_day", {"duration": 1441}, 400),
    ("zero_price", {"basePrice": 0}, 201),
    ("one_cent", {"basePrice": 0.01}, 201),
    ("negative_price", {"basePrice": -0.01}, 400),
    ("fractional_cent", {"basePrice": 0.001}, 400),
    ("missing_base_price", {"basePrice": None}, 400),
    ("maximum_numeric_price", {"basePrice": 9999999999.99}, 201),
    ("over_maximum_numeric_price", {"basePrice": 10000000000}, 400),
    ("negative_before_buffer", {"bufferBefore": -1}, 400),
    ("maximum_before_buffer", {"bufferBefore": 240}, 201),
    ("above_maximum_before_buffer", {"bufferBefore": 241}, 400),
    ("negative_after_buffer", {"bufferAfter": -1}, 400),
    ("maximum_after_buffer", {"bufferAfter": 240}, 201),
    ("above_maximum_after_buffer", {"bufferAfter": 241}, 400),
)


def procedure_case(changes, expected_status):
    def exercise(self):
        client = self.clinic.client
        code = "QA-" + uuid4().hex[:16].upper()
        status, result = client.request(
            "/procedures",
            "POST",
            {
                "name": code,
                "code": code,
                "duration": 30,
                "basePrice": 100,
                "active": True,
                **changes,
            },
        )
        self.assertEqual(status, expected_status, result)
        listing_status, procedures = client.request("/procedures")
        self.assertEqual(listing_status, 200)
        matches = [item for item in procedures if item["code"] == code]
        if expected_status == 201:
            self.assertEqual([item["id"] for item in matches], [result["id"]])
            for field, value in changes.items():
                self.assertEqual(matches[0][field], value)
        else:
            self.assertEqual(result["code"], "invalid_procedure")
            self.assertEqual(matches, [])

    return exercise


for label, changes, expected, error in PATIENT_CASES:
    setattr(
        ClinicRulesContract,
        f"test_PA_02_{label}",
        patient_case(changes, expected, error),
    )

for label, changes, expected in CATALOG_CASES:
    setattr(
        ClinicRulesContract, f"test_PC_06_{label}", procedure_case(changes, expected)
    )


class LifecycleContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.clinic = ClinicFixture()
        f = cls.clinic
        cls.actors = {
            "admin": (f.client, f.actor),
            "reception": f.actor_client("reception")[:2],
            "dentist": f.actor_client("dentist", dentist_id=f.dentist)[:2],
        }

    def appointment(self, index, initial, future):
        f = self.clinic
        identifier = str(uuid4())
        day = f.day + timedelta(weeks=index if future else -(index + 6))
        postgres(f"""
            INSERT INTO odonto.appointments
                (id,clinic_id,dentist_id,unit_id,patient_id,procedure_id,mode,starts_at,ends_at,
                 busy_start,busy_end,duration,amount,currency,price_source,status,source)
            VALUES ('{identifier}','{f.clinic}','{f.dentist}','{f.unit}','{f.patient}',
                    '{f.procedure}','private','{day} 11:00Z','{day} 11:30Z',
                    '{day} 11:00Z','{day} 11:30Z',30,100,'BRL','base','{initial}','manual');
        """)
        return f"/appointments/{identifier}"

    def test_AT_04_notification_stays_private_and_read_is_idempotent(self):
        f = self.clinic
        visit = self.appointment(200, "scheduled", True)
        visit_id = visit.rsplit("/", 1)[1]
        status, _ = f.client.request(visit + "/status", "POST", {"action": "confirm"})
        self.assertEqual(status, 200)
        reception, _ = self.actors["reception"]
        dentist, _ = self.actors["dentist"]
        inbox = reception.request("/notifications")[1]
        notice = next(item for item in inbox if item["appointmentId"] == visit_id)
        mark = f"/notifications/{notice['id']}/read"
        self.assertEqual(dentist.request(mark, "PUT")[0], 404)
        self.assertEqual(reception.request(mark, "PUT")[0], 204)
        first = next(
            item
            for item in reception.request("/notifications")[1]
            if item["id"] == notice["id"]
        )
        self.assertIsNotNone(first["readAt"])
        self.assertEqual(reception.request(mark, "PUT")[0], 204)
        second = next(
            item
            for item in reception.request("/notifications")[1]
            if item["id"] == notice["id"]
        )
        self.assertEqual(second["readAt"], first["readAt"])


# Each row defines outcomes in the order confirm, cancel, complete, absent, restore.
LIFECYCLE_CASES = (
    (
        "scheduled",
        True,
        ("confirmed", "cancelled", "not_started", "not_started", "same"),
    ),
    ("confirmed", True, ("same", "cancelled", "not_started", "not_started", "invalid")),
    ("cancelled", True, ("invalid", "same", "invalid", "invalid", "scheduled")),
    ("scheduled", False, ("confirmed", "cancelled", "completed", "absent", "same")),
    ("confirmed", False, ("same", "cancelled", "completed", "absent", "invalid")),
    ("completed", False, ("invalid", "invalid", "same", "invalid", "unavailable")),
    ("absent", False, ("invalid", "invalid", "invalid", "same", "unavailable")),
    ("cancelled", False, ("invalid", "same", "invalid", "invalid", "unavailable")),
)
ACTION_ROLES = {
    "confirm": {"admin", "reception"},
    "cancel": {"admin", "reception"},
    "complete": {"admin", "reception", "dentist"},
    "absent": {"admin", "reception", "dentist"},
    "restore": {"admin"},
}
LIFECYCLE_ERRORS = {
    "invalid": (409, "invalid_transition"),
    "not_started": (409, "appointment_not_started"),
    "unavailable": (409, "slot_unavailable"),
    "forbidden": (403, "forbidden"),
}


def lifecycle_case(index, initial, future, action, role, outcome):
    def exercise(self):
        f = self.clinic
        actor, actor_id = self.actors[role]
        path = self.appointment(index, initial, future)
        reason = "Correção sintética" if action in {"cancel", "restore"} else None
        status, result = actor.request(
            path + "/status", "POST", {"action": action, "reason": reason}
        )
        final_state = (
            initial if outcome in LIFECYCLE_ERRORS or outcome == "same" else outcome
        )
        if outcome in LIFECYCLE_ERRORS:
            self.assertEqual((status, result["code"]), LIFECYCLE_ERRORS[outcome])
        else:
            self.assertEqual((status, result["status"]), (200, final_state))
        read_status, saved = f.client.request(path)
        self.assertEqual(read_status, 200)
        self.assertEqual(saved["status"], final_state)
        history_status, events = f.client.request(path + "/history")
        self.assertEqual(history_status, 200)
        if final_state == initial:
            self.assertEqual(events, [])
        else:
            self.assertEqual(len(events), 1)
            event = events[0]
            self.assertEqual(
                (
                    event["previousStatus"],
                    event["status"],
                    event["actorId"],
                    event["action"],
                    event["reason"],
                ),
                (initial, final_state, actor_id, action, reason),
            )

    return exercise


for row, (initial, future, outcomes) in enumerate(LIFECYCLE_CASES):
    for action_index, (action, outcome) in enumerate(
        zip(ACTION_ROLES, outcomes, strict=True)
    ):
        for role_index, role in enumerate(("admin", "reception", "dentist")):
            boundary = "future" if future else "past"
            expected = outcome if role in ACTION_ROLES[action] else "forbidden"
            index = row * 15 + action_index * 3 + role_index + 1
            setattr(
                LifecycleContract,
                f"test_AT_02_{initial}_{boundary}_{action}_{role}",
                lifecycle_case(index, initial, future, action, role, expected),
            )


class QuotePrecedenceContract(unittest.TestCase):
    def quote(self, fixture):
        status, quote = fixture.client.request("/quotes", "POST", fixture.context())
        self.assertEqual(status, 200, quote)
        return quote

    def price_line(self, fixture, scope, amount, duration, active=True):
        scopes = {
            "clinic": {},
            "dentist": {"dentistId": fixture.dentist},
            "unit": {"unitId": fixture.unit},
        }
        status, table = fixture.client.request(
            "/price-tables",
            "POST",
            {
                "name": f"Tabela {scope}",
                "scope": scope,
                "active": True,
                **scopes[scope],
            },
        )
        self.assertEqual(status, 201, table)
        path = f"/price-tables/{table['id']}/lines/{fixture.procedure}"
        status, problem = fixture.client.request(
            path,
            "PUT",
            {"amount": amount, "duration": duration, "active": active},
        )
        self.assertEqual(status, 204, problem)
        return table["id"]


PRICE_ROWS = (
    ((), ("base", 100, 30)),
    (("clinic",), ("clinic", 91, 35)),
    (("unit",), ("unit", 78, 40)),
    (("dentist",), ("dentist", 65, 45)),
    (("clinic", "unit"), ("unit", 78, 40)),
    (("clinic", "dentist"), ("dentist", 65, 45)),
    (("unit", "dentist"), ("dentist", 65, 45)),
    (("clinic", "unit", "dentist"), ("dentist", 65, 45)),
)


def quote_case(scopes, expected):
    def exercise(self):
        fixture = ClinicFixture()
        prices = {"clinic": (91, 35), "unit": (78, 40), "dentist": (65, 45)}
        table_ids = {
            scope: self.price_line(fixture, scope, *prices[scope])
            for scope in reversed(scopes)
        }
        quote = self.quote(fixture)
        self.assertEqual(
            (quote["source"], quote["amount"], quote["duration"]), expected
        )
        self.assertEqual(quote["tableId"], table_ids.get(expected[0]))
        self.assertEqual(self.quote(fixture)["key"], quote["key"])

    return exercise


for scopes, expected in PRICE_ROWS:
    identifier = "_".join(scopes) or "base_only"
    setattr(
        QuotePrecedenceContract,
        f"test_PC_15_{identifier}",
        quote_case(scopes, expected),
    )


class ScheduleContentionContract(unittest.TestCase):
    def race(self, fixture, *requests):
        barrier = threading.Barrier(len(requests), timeout=6)

        def send(request):
            caller = Client()
            caller.session_token = fixture.client.session_token
            barrier.wait()
            return caller.request(request[0], "POST", request[1])

        with concurrent.futures.ThreadPoolExecutor(max_workers=len(requests)) as pool:
            return list(pool.map(send, requests))

    def request_for(self, fixture, unit, offset=0):
        context = fixture.context(unitId=unit)
        response, schedule = fixture.client.request(
            "/availability",
            "POST",
            {"context": context, "day": fixture.day.isoformat()},
        )
        self.assertEqual(response, 200, schedule)
        slot = schedule["slots"][offset]
        return {
            "context": context,
            "start": slot["start"],
            "quoteKey": schedule["quote"]["key"],
        }, slot

    def second_unit(self, f, buffer):
        unit = str(uuid4())
        weekday = f.day.isoweekday()
        postgres(f"""
            INSERT INTO odonto.units (id,clinic_id,code,name,address,city,uf,active)
                VALUES ('{unit}','{f.clinic}','QA-2','Outra unidade','Rua B','São Paulo','SP',true);
            INSERT INTO odonto.unit_hours (clinic_id,unit_id,weekday,opens,closes)
                VALUES ('{f.clinic}','{unit}',{weekday},480,720);
            INSERT INTO odonto.dentist_units (clinic_id,dentist_id,unit_id)
                VALUES ('{f.clinic}','{f.dentist}','{unit}');
            INSERT INTO odonto.dentist_hours (clinic_id,dentist_id,unit_id,weekday,opens,closes,step)
                VALUES ('{f.clinic}','{f.dentist}','{unit}',{weekday},480,720,15);
            UPDATE odonto.dentist_hours SET step=15 WHERE clinic_id='{f.clinic}';
            UPDATE odonto.dentists SET buffer_before={buffer},buffer_after={buffer}
                WHERE id='{f.dentist}';
        """)
        return unit

    def test_AG_06_global_block_and_booking_cannot_both_win(self):
        f = ClinicFixture()
        request, slot = self.request_for(f, f.unit)
        block = {
            "dentistId": f.dentist,
            "start": slot["start"],
            "end": slot["end"],
            "reason": "Bloqueio QA",
        }
        booked, blocked = self.race(
            f, ("/appointments", request), ("/schedule-blocks", block)
        )
        self.assertEqual(sorted((booked[0], blocked[0])), [201, 409])
        if booked[0] == 201:
            self.assertEqual(blocked[1]["code"], "occupied_block")
            history = f.client.request(f"/appointments/{booked[1]['id']}/history")[1]
            self.assertEqual([entry["action"] for entry in history], ["created"])
        else:
            self.assertEqual(booked[1]["code"], "slot_unavailable")
        count = postgres(f"""
            SELECT count(*) FROM odonto.appointments WHERE clinic_id='{f.clinic}';
            SELECT count(*) FROM odonto.schedule_blocks WHERE clinic_id='{f.clinic}';
        """).splitlines()
        self.assertEqual(
            list(map(int, count)), [int(booked[0] == 201), int(blocked[0] == 201)]
        )

    def test_AG_03_unit_block_only_removes_availability_in_that_unit(self):
        f = ClinicFixture()
        other = self.second_unit(f, 0)
        _, slot = self.request_for(f, f.unit)
        block = {
            "dentistId": f.dentist,
            "unitId": f.unit,
            "start": slot["start"],
            "end": slot["end"],
            "reason": "Unidade QA",
        }
        self.assertEqual(f.client.request("/schedule-blocks", "POST", block)[0], 201)
        self.assertNotIn(slot, f.availability()[1]["slots"])
        self.assertEqual(self.request_for(f, other)[1], slot)


def across_units_case(offset, buffer, successes):
    def exercise(self):
        f = ClinicFixture()
        second_unit = self.second_unit(f, buffer)
        first, _ = self.request_for(f, f.unit)
        second, _ = self.request_for(f, second_unit, offset=offset)
        responses = self.race(f, ("/appointments", first), ("/appointments", second))
        self.assertEqual(
            sorted(status for status, _ in responses),
            [201] * successes + [409] * (2 - successes),
            responses,
        )
        for status, item in responses:
            if status == 409:
                self.assertEqual(item["code"], "slot_unavailable")
            else:
                history = f.client.request(f"/appointments/{item['id']}/history")[1]
                self.assertEqual([entry["action"] for entry in history], ["created"])
        count = postgres(
            f"SELECT count(*) FROM odonto.appointments WHERE clinic_id='{f.clinic}';"
        )
        self.assertEqual(int(count), successes)

    return exercise


for suffix, offset, buffer, successes in (
    ("same_start", 0, 0, 1),
    ("partial_overlap", 1, 0, 1),
    ("exactly_adjacent", 2, 0, 2),
    ("adjacent_with_buffers", 2, 5, 1),
):
    setattr(
        ScheduleContentionContract,
        f"test_AG_06_across_units_{suffix}",
        across_units_case(offset, buffer, successes),
    )
