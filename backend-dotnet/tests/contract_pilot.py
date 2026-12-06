"""Billing simulation, public interest, and insurance behavior of the pilot."""

from datetime import date, timedelta
import unittest
from uuid import uuid4

from contract_clinic import ClinicFixture
from http_support import Client
from stack_sql import postgres


class PilotContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.clinic = ClinicFixture()
        cls.operator, _, _ = cls.clinic.actor_client("operator")

    def test_CM_04_interested_email_is_protected_and_visible_to_platform_only(self):
        email = f"interesse-{uuid4().hex}@example.test"
        client = Client()
        status, response = client.request(
            "/interests",
            "POST",
            {
                "name": "Clínica interessada",
                "clinic": "Unidade de teste",
                "email": email.upper(),
            },
        )
        self.assertEqual(status, 201, response)
        self.assertEqual(set(response), {"protocol"})
        protocol = response["protocol"]
        protected = postgres(
            f"SELECT protected_email FROM odonto.interests WHERE id='{protocol}';"
        )
        self.assertTrue(protected)
        self.assertNotIn(email, protected)
        self.assertEqual(client.request("/operations/interests")[0], 401)
        self.assertEqual(self.clinic.client.request("/operations/interests")[0], 403)
        status, records = self.operator.request("/operations/interests")
        self.assertEqual(status, 200)
        record = next(item for item in records if item["id"] == protocol)
        self.assertEqual(record["email"], email)

    def test_CM_07_only_platform_operator_can_page_clinics_with_subscription(self):
        marker = f"paginacao-{uuid4().hex}"
        expected = set(
            postgres(f"""
            WITH added AS (
                INSERT INTO odonto.clinics (id, slug, name)
                SELECT md5('{marker}' || n)::uuid, '{marker}-' || n,
                       'Clínica sintética com nome compartilhado'
                FROM generate_series(1, 52) n
                RETURNING id, slug
            )
            INSERT INTO odonto.subscriptions (clinic_id, plan)
            SELECT id, CASE WHEN right(slug, 1) = '0' THEN 'solo' ELSE 'clinic' END
            FROM added RETURNING clinic_id::text;
            """).splitlines()
        )
        path = "/operations/clinics"
        try:
            self.assertEqual(Client().request(path)[0], 401)
            self.assertEqual(self.clinic.client.request(path)[0], 403)
            status, first = self.operator.request(path)
            self.assertEqual(status, 200, first)
            self.assertEqual(len(first), 50)
            self.assertEqual(self.operator.request(path + "?offset=-1"), (200, first))
            total = int(postgres("SELECT count(*) FROM odonto.subscriptions;"))
            pages = []
            for offset in range(0, total + 50, 50):
                status, page = self.operator.request(f"{path}?offset={offset}")
                self.assertEqual(status, 200, page)
                self.assertLessEqual(len(page), 50)
                pages.extend(page)
            matches = [item for item in pages if item["slug"].startswith(marker)]
            self.assertEqual(len(matches), 52)
            self.assertEqual({item["id"] for item in matches}, expected)
            self.assertEqual([item["id"] for item in matches], sorted(expected))
            for item in matches:
                self.assertEqual(set(item), {"id", "slug", "name", "state", "plan"})
                self.assertEqual(item["state"], "active")
                self.assertEqual(
                    item["plan"], "solo" if item["slug"].endswith("0") else "clinic"
                )
        finally:
            postgres(f"""
                DELETE FROM odonto.subscriptions WHERE clinic_id IN (
                    SELECT id FROM odonto.clinics WHERE slug LIKE '{marker}-%'
                );
                DELETE FROM odonto.clinics WHERE slug LIKE '{marker}-%';
                """)

    def test_CM_07_duplicate_admin_email_rolls_back_new_clinic_and_subscription(self):
        _, _, existing_email = self.clinic.actor_client("admin")
        slug = "rollback-" + uuid4().hex
        status, error = self.operator.request(
            "/operations/clinics",
            "POST",
            {
                "slug": slug,
                "name": "Falha esperada",
                "plan": "solo",
                "adminEmail": existing_email,
                "adminName": "Administrador que já existe",
            },
        )
        self.assertEqual(status, 409, error)
        self.assertEqual(
            postgres(f"SELECT count(*) FROM odonto.clinics WHERE slug='{slug}';"), "0"
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.users WHERE email='{existing_email}';"
            ),
            "1",
        )

    def test_CM_03_repeated_event_is_idempotent_and_changed_duplicate_is_rejected(self):
        f = ClinicFixture()
        path = f"/operations/clinics/{f.clinic}/subscription"
        identifier = str(uuid4())
        event = {"eventId": identifier, "sequence": 2, "plan": "solo"}
        self.assertEqual(self.operator.request(path, "PUT", event)[0], 200)
        self.assertEqual(self.operator.request(path, "PUT", event)[0], 200)
        status, error = self.operator.request(path, "PUT", dict(event, plan="clinic"))
        self.assertEqual((status, error["code"]), (409, "event_conflict"))
        self.assertEqual(
            f.client.request("/clinic/subscription")[1]["plan"]["code"], "solo"
        )
        self.assertEqual(
            postgres(f"""
            SELECT count(*) FROM odonto.billing_events WHERE clinic_id='{f.clinic}';
            SELECT count(*) FROM odonto.audit WHERE object_id='{identifier}' AND action='billing.simulated';
            """).splitlines(),
            ["1", "1"],
        )

    def test_CM_03_limits_and_due_date_are_checked_before_simulation_changes(self):
        f = ClinicFixture()
        path = f"/operations/clinics/{f.clinic}/subscription"
        event = {"eventId": str(uuid4()), "sequence": 1, "plan": "clinic"}
        for edits in (
            {"eventId": str("00000000-0000-0000-0000-000000000000")},
            {"sequence": 0},
        ):
            with self.subTest(edits=edits):
                status, result = self.operator.request(
                    path, "PUT", dict(event, **edits)
                )
                self.assertEqual((status, result.get("code")), (400, "invalid_event"))
        self.assertEqual(
            self.operator.request(
                f"/operations/clinics/{uuid4()}/subscription", "PUT", event
            )[0],
            404,
        )
        tomorrow = (date.today() + timedelta(days=2)).isoformat()
        status, saved = self.operator.request(
            path, "PUT", dict(event, overdueSince=tomorrow)
        )
        self.assertEqual(status, 200, saved)
        status, problem = self.operator.request(path, "PUT", event)
        self.assertEqual((status, problem.get("code")), (409, "event_conflict"))
        self.assertEqual(f.client.request("/clinic/subscription"), (200, saved))
        self.assertEqual(
            f.client.request("/dashboard/summary")[1]["billing"], saved["state"]
        )
        self.assertEqual(saved["state"]["daysOverdue"], 0)
        self.assertFalse(saved["state"]["showNotice"])


def overdue_case(days, state, notice):
    def exercise(self):
        f = ClinicFixture()
        path = f"/operations/clinics/{f.clinic}/subscription"
        local = date.fromisoformat(
            postgres(
                "SELECT (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date;"
            )
        )
        due = (local - timedelta(days=days)).isoformat()
        status, result = self.operator.request(
            path,
            "PUT",
            {
                "eventId": str(uuid4()),
                "sequence": 1,
                "plan": "clinic",
                "overdueSince": due,
            },
        )
        self.assertEqual(status, 200, result)
        expected = {
            "code": state,
            "daysOverdue": days,
            "canOperate": state != "suspended",
            "showNotice": notice,
        }
        self.assertEqual(result["state"], expected)
        self.assertEqual(f.client.request("/clinic/subscription")[1]["state"], expected)
        new_unit = {
            "name": "Unidade de carência",
            "code": "QA-FASE",
            "address": "Rua A",
            "city": "São Paulo",
            "uf": "SP",
            "active": True,
        }
        created, payload = f.client.request("/units", "POST", new_unit)
        if state == "suspended":
            self.assertEqual(
                (created, payload["code"]), (409, "subscription_suspended")
            )
        else:
            self.assertEqual(created, 201, payload)
        units = f.client.request("/units")[1]
        self.assertEqual(
            sum(item["code"] == "QA-FASE" for item in units), int(state != "suspended")
        )

    return exercise


for days, state, notice in (
    (0, "active", True),
    (1, "grace", False),
    (3, "grace", True),
    (7, "grace", True),
    (8, "suspended", False),
):
    setattr(
        PilotContract,
        f"test_CM_03_operational_state_after_{days}_days",
        overdue_case(days, state, notice),
    )


class InsuranceContract(unittest.TestCase):
    def test_CL_04_insurer_inactivation_preserves_masked_patient_card_and_history(self):
        f = ClinicFixture()
        patient = f"/patients/{f.patient}"
        card = "CARTAO-EXCLUSIVO-" + uuid4().hex[:16]
        insurer_data = {"name": "Operadora sintética", "code": "QA", "active": True}
        status, insurer = f.client.request("/insurers", "POST", insurer_data)
        self.assertEqual(status, 201, insurer)
        status, plan = f.client.request(
            "/insurance-plans",
            "POST",
            {"name": "Plano sintético", "insurerId": insurer["id"], "active": True},
        )
        self.assertEqual(status, 201, plan)
        status, _ = f.client.request(
            patient,
            "PUT",
            {
                "name": "Paciente QA",
                "dentistId": f.dentist,
                "ageGroup": "adult",
                "state": "active",
                "phone": "11911112222",
                "planId": plan["id"],
                "card": card,
            },
        )
        self.assertEqual(status, 200)
        status, error = f.client.request("/quotes", "POST", f.context(mode="insurance"))
        self.assertEqual((status, error["code"]), (409, "missing_plan_rate"))
        status, table = f.client.request(
            "/price-tables",
            "POST",
            {
                "scope": "insurance",
                "name": "Tabela zero",
                "planId": plan["id"],
                "active": True,
            },
        )
        self.assertEqual(status, 201, table)
        self.assertEqual(
            f.client.request(
                f"/price-tables/{table['id']}/lines/{f.procedure}",
                "PUT",
                {"amount": 0, "active": True},
            )[0],
            204,
        )
        status, result = f.client.request(
            "/availability",
            "POST",
            {
                "context": f.context(mode="insurance"),
                "day": f.day.isoformat(),
            },
        )
        self.assertEqual(status, 200, result)
        book = {
            "context": f.context(mode="insurance"),
            "start": result["slots"][0]["start"],
            "quoteKey": result["quote"]["key"],
        }
        status, visit = f.client.request("/appointments", "POST", book)
        self.assertEqual(status, 201, visit)
        self.assertEqual(
            (visit["amount"], visit["duration"], visit["planName"]),
            (0, 30, "Plano sintético"),
        )
        path = f"/insurers/{insurer['id']}"
        self.assertEqual(
            f.client.request(path, "PUT", dict(insurer_data, active=False))[0], 204
        )
        status, error = f.client.request("/quotes", "POST", f.context(mode="insurance"))
        self.assertEqual((status, error["code"]), (409, "plan_unavailable"))
        self.assertEqual(
            f.client.request("/quotes", "POST", f.context())[1]["amount"], 100
        )
        self.assertEqual(f.client.request(patient)[1]["card"], card)
        protected = postgres(
            f"SELECT protected_card FROM odonto.patients WHERE id='{f.patient}';"
        )
        self.assertTrue(protected)
        self.assertNotIn(card, protected)
        self.assertNotIn(card, str(f.client.request("/patients")[1]))
        self.assertNotIn(card, str(f.client.request("/clinic/audit")[1]))
        historic = f.client.request(f"/appointments/{visit['id']}")[1]
        self.assertEqual(
            (historic["amount"], historic["planName"]), (0, "Plano sintético")
        )
        self.assertNotIn(card, str(historic))
