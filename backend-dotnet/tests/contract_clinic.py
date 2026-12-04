"""Scenarios for a synthetic clinic with a small, isolated schedule."""

from datetime import date, timedelta
import concurrent.futures
import hashlib
import os
import re
import subprocess
import threading
import unittest
from urllib.parse import urlencode
from uuid import uuid4

from http_support import Client


def postgres(sql):
    project = os.environ.get("MODO_TEST_PROJECT", "")
    if not re.fullmatch(r"modo-test-[0-9a-f]{12}", project):
        raise RuntimeError("Use run_stack.py for disposable PostgreSQL fixtures")
    result = subprocess.run(
        [
            "docker",
            "compose",
            "-p",
            project,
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
        input=sql,
        encoding="utf-8",
        capture_output=True,
        timeout=20,
    )
    if result.returncode:
        raise AssertionError(result.stderr)
    return result.stdout.strip()


class ClinicFixture:
    def __init__(self):
        (
            self.clinic,
            self.unit,
            self.dentist,
            self.other_dentist,
            self.patient,
            self.procedure,
        ) = (str(uuid4()) for _ in range(6))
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
                VALUES ('{self.clinic}','{self.clinic}','Clínica de teste');
            INSERT INTO odonto.subscriptions (clinic_id,plan) VALUES ('{self.clinic}','clinic');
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


class ClinicRulesContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.clinic = ClinicFixture()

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
