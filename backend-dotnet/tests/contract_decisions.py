"""Boundary and failure decisions across the clinic administration API."""

from datetime import timedelta
import unittest
from uuid import uuid4

from contract_clinic import ClinicFixture
from stack_sql import postgres


class ClinicConfigurationContract(unittest.TestCase):
    def test_EQ_02_settings_reject_invalid_defaults_without_persisting(self):
        f = ClinicFixture()
        path = "/clinic/settings"
        status, original = f.client.request(path)
        self.assertEqual(status, 200)
        cases = [
            ("slotMinutes", 4, "invalid_schedule_defaults"),
            ("slotMinutes", 241, "invalid_schedule_defaults"),
            ("bufferBefore", -1, "invalid_schedule_defaults"),
            ("bufferBefore", 241, "invalid_schedule_defaults"),
            ("bufferAfter", -1, "invalid_schedule_defaults"),
            ("bufferAfter", 241, "invalid_schedule_defaults"),
            ("uf", "XX", "invalid_uf"),
            ("timeZone", "Invalid/Zone", "invalid_timezone"),
        ]
        for field, value, code in cases:
            with self.subTest(field=field, value=value):
                status, problem = f.client.request(
                    path, "PUT", dict(original, **{field: value})
                )
                self.assertEqual((status, problem.get("code")), (400, code))
                self.assertEqual(f.client.request(path), (200, original))
        limits = dict(
            original, slotMinutes=240, bufferBefore=240, bufferAfter=240, uf="sp"
        )
        status, saved = f.client.request(path, "PUT", limits)
        self.assertEqual(status, 200, saved)
        self.assertEqual(
            (
                saved["slotMinutes"],
                saved["bufferBefore"],
                saved["bufferAfter"],
                saved["uf"],
            ),
            (240, 240, 240, "SP"),
        )
        self.assertEqual(f.client.request(path), (200, saved))

    def test_EQ_05_missing_units_and_specialties_cannot_be_updated(self):
        f = ClinicFixture()
        missing = uuid4()
        units = f.client.request("/units")
        self.assertEqual(
            f.client.request(
                f"/units/{missing}",
                "PUT",
                {
                    "code": "QA",
                    "name": "Inexistente",
                    "address": "Rua A",
                    "city": "São Paulo",
                    "uf": "SP",
                    "active": True,
                },
            )[0],
            404,
        )
        self.assertEqual(f.client.request("/units"), units)
        self.assertEqual(
            f.client.request(
                f"/specialties/{missing}",
                "PUT",
                {"name": "Inexistente", "active": True},
            )[0],
            404,
        )
        self.assertEqual(f.client.request("/specialties"), (200, []))

    def test_EQ_14_dentist_registration_validates_status_cro_and_buffers(self):
        f = ClinicFixture()
        before = f.client.request("/dentists")
        cases = [
            {"state": "unsupported"},
            {"cro": "ABC"},
            {"cro": "123!"},
            {"bufferBefore": -1},
            {"bufferBefore": 241},
            {"bufferAfter": -1},
            {"bufferAfter": 241},
        ]
        for edits in cases:
            with self.subTest(edits=edits):
                status, problem = f.client.request(
                    "/dentists",
                    "POST",
                    dict(
                        {
                            "name": "Profissional QA",
                            "state": "draft",
                            "cro": "A-123",
                            "croUf": "SP",
                        },
                        **edits,
                    ),
                )
                self.assertEqual(
                    (status, problem.get("code")), (400, "invalid_dentist")
                )
        self.assertEqual(f.client.request("/dentists"), before)

    def test_EQ_16_dentist_activation_requires_assignment_cro_and_active_specialty(
        self,
    ):
        f = ClinicFixture()
        client = f.client
        body = {
            "name": "Profissional QA",
            "cro": "123",
            "croUf": "SP",
            "state": "draft",
        }
        status, draft = client.request("/dentists", "POST", body)
        self.assertEqual(status, 201, draft)
        self.assertEqual(
            client.request(f"/dentists/{draft['id']}/invite", "POST")[1]["code"],
            "dentist_not_ready",
        )
        path = f"/dentists/{draft['id']}"
        active = dict(body, state="active")
        status, problem = client.request(path, "PUT", active)
        self.assertEqual((status, problem.get("code")), (400, "dentist_not_ready"))
        self.assertEqual(client.request(path + f"/units/{f.unit}", "PUT", {})[0], 204)
        for edits, code in (
            ({"cro": None}, "dentist_not_ready"),
            ({"croUf": None}, "dentist_not_ready"),
            ({"specialties": [str(uuid4())]}, "invalid_specialty"),
        ):
            with self.subTest(edits=edits):
                status, problem = client.request(path, "PUT", dict(active, **edits))
                self.assertEqual((status, problem.get("code")), (400, code))
                self.assertEqual(client.request(path)[1]["dentist"]["state"], "draft")
        self.assertEqual(client.request(path, "PUT", active)[0], 204)
        self.assertEqual(client.request(path)[1]["dentist"]["state"], "active")
        self.assertEqual(
            client.request(path + "/invite", "POST")[1]["code"], "dentist_not_ready"
        )
        self.assertEqual(
            client.request(
                path,
                "PUT",
                dict(active, email="invited-" + draft["id"] + "@example.test"),
            )[0],
            204,
        )
        self.assertEqual(client.request(path + "/invite", "POST")[0], 201)
        status, problem = client.request(path + "/invite", "POST")
        self.assertEqual((status, problem.get("code")), (409, "invite_conflict"))

    def test_EQ_18_dentist_hours_require_valid_weekday_step_and_assigned_unit(self):
        f = ClinicFixture()
        path = f"/dentists/{f.dentist}/units/{f.unit}/hours"
        original = f.client.request(f"/dentists/{f.dentist}")
        hours = {"opens": 480, "closes": 720}
        for day, step in ((0, 30), (8, 30), (1, 4), (1, 241)):
            with self.subTest(day=day, step=step):
                status, problem = f.client.request(
                    f"{path}/{day}", "PUT", dict(hours, step=step)
                )
                self.assertEqual((status, problem.get("code")), (400, "invalid_hours"))
        missing = f"/dentists/{f.dentist}/units/{uuid4()}/hours/1"
        self.assertEqual(f.client.request(missing, "PUT", dict(hours, step=30))[0], 404)
        self.assertEqual(f.client.request(f"/dentists/{f.dentist}"), original)


class PriceDecisionContract(unittest.TestCase):
    def test_PC_11_tables_require_exactly_the_target_for_their_scope(self):
        f = ClinicFixture()
        cases = [
            {"scope": "global"},
            {"scope": "unit"},
            {"scope": "dentist"},
            {"scope": "insurance"},
            {"scope": "clinic", "unitId": f.unit},
            {"scope": "clinic", "dentistId": f.dentist},
            {"scope": "clinic", "planId": str(uuid4())},
        ]
        for target in cases:
            with self.subTest(target=target):
                status, problem = f.client.request(
                    "/price-tables",
                    "POST",
                    dict(
                        name="Tabela",
                        active=True,
                        **target,
                    ),
                )
                self.assertEqual(
                    (status, problem.get("code")), (400, "invalid_price_scope")
                )
        self.assertEqual(f.client.request("/price-tables"), (200, []))

    def test_PC_11_tables_respect_tenant_and_inactive_dentist(self):
        f = ClinicFixture()
        client = f.client
        status, dentist = client.request("/dentists", "POST", {"name": "Rascunho"})
        self.assertEqual(status, 201, dentist)
        body = {"name": "Tabela", "scope": "dentist", "dentistId": dentist["id"]}
        status, problem = client.request(
            "/price-tables", "POST", dict(body, active=True)
        )
        self.assertEqual((status, problem.get("code")), (400, "inactive_dentist"))
        self.assertEqual(
            client.request("/price-tables", "POST", dict(body, active=False))[0], 201
        )
        missing = uuid4()
        self.assertEqual(
            client.request(
                "/price-tables",
                "POST",
                {
                    "name": "Tabela",
                    "scope": "insurance",
                    "planId": str(missing),
                },
            )[0],
            404,
        )
        self.assertEqual(
            client.request(
                f"/price-tables/{missing}",
                "PUT",
                {
                    "name": "Tabela",
                    "scope": "clinic",
                },
            )[0],
            404,
        )
        self.assertEqual(len(client.request("/price-tables")[1]), 1)

    def test_PC_14_price_line_bounds_and_missing_targets_preserve_previous_price(self):
        f = ClinicFixture()
        client = f.client
        status, table = client.request(
            "/price-tables",
            "POST",
            {
                "name": "Tabela QA",
                "scope": "clinic",
                "active": True,
            },
        )
        self.assertEqual(status, 201, table)
        lines = f"/price-tables/{table['id']}/lines"
        path = f"{lines}/{f.procedure}"
        body = {"amount": 30, "duration": 30, "active": True}
        self.assertEqual(client.request(path, "PUT", body)[0], 204)
        before = client.request(lines)
        for edits in (
            {"amount": None},
            {"amount": -1},
            {"duration": 0},
            {"duration": 1441},
        ):
            with self.subTest(edits=edits):
                status, problem = client.request(path, "PUT", dict(body, **edits))
                self.assertEqual((status, problem.get("code")), (400, "invalid_price"))
        self.assertEqual(client.request(f"{lines}/{uuid4()}", "PUT", body)[0], 404)
        self.assertEqual(
            client.request(f"/price-tables/{uuid4()}/lines/{f.procedure}", "PUT", body)[
                0
            ],
            404,
        )
        self.assertEqual(client.request(lines), before)

    def test_PC_15_quote_rejects_mismatched_dentist_invalid_mode_and_missing_procedure(
        self,
    ):
        f = ClinicFixture()
        for changes, expected in (
            ({"dentistId": f.other_dentist}, (400, "patient_dentist")),
            ({"mode": "unknown"}, (400, "invalid_quote_context")),
            ({"procedureId": str(uuid4())}, (404, "not_found")),
        ):
            with self.subTest(changes=changes):
                status, problem = f.client.request(
                    "/quotes", "POST", f.context(**changes)
                )
                self.assertEqual((status, problem.get("code")), expected)
        dentist, _, _ = f.actor_client("dentist", f.dentist)
        self.assertEqual(dentist.request("/quotes", "POST", f.context())[0], 200)


class PatientDecisionContract(unittest.TestCase):
    def test_PA_07_responsible_needs_contact_before_saving(self):
        f = ClinicFixture()
        path = f"/patients/{f.patient}/responsibles"
        status, problem = f.client.request(
            path,
            "POST",
            {
                "name": "Responsável",
                "relation": "Pai",
                "legal": True,
                "active": True,
            },
        )
        self.assertEqual((status, problem.get("code")), (400, "invalid_contact"))
        self.assertEqual(f.client.request(path), (200, []))

    def test_PA_08_active_minor_keeps_the_only_legal_responsible_on_rejected_edit(self):
        f = ClinicFixture()
        client = f.client
        patient = f"/patients/{f.patient}"
        people = patient + "/responsibles"
        person = {
            "name": "Responsável QA",
            "relation": "Mãe",
            "email": "guardia@example.test",
            "legal": True,
            "active": True,
        }
        status, created = client.request(people, "POST", person)
        self.assertEqual(status, 201, created)
        birth = (f.day - timedelta(days=3650)).isoformat()
        body = {
            "name": "Paciente",
            "dentistId": f.dentist,
            "state": "active",
            "ageGroup": "minor",
            "dateOfBirth": birth,
        }
        self.assertEqual(client.request(patient, "PUT", body)[0], 200)
        detail = people + f"/{created['id']}"
        before = client.request(people)
        for edits in ({"active": False}, {"legal": False}):
            with self.subTest(edits=edits):
                status, problem = client.request(detail, "PUT", dict(person, **edits))
                self.assertEqual(
                    (status, problem.get("code")), (409, "responsible_required")
                )
                self.assertEqual(client.request(people), before)
        self.assertEqual(client.request(f"{people}/{uuid4()}", "PUT", person)[0], 404)
        self.assertEqual(
            client.request(detail, "PUT", dict(person, name="Nome corrigido"))[0], 200
        )
        self.assertEqual(client.request(people)[1][0]["name"], "Nome corrigido")

    def test_PA_05_only_admin_can_reactivate_and_patient_cannot_be_transferred(self):
        f = ClinicFixture()
        reception, _, _ = f.actor_client("reception")
        path = f"/patients/{f.patient}"
        body = {
            "name": "Paciente",
            "dentistId": f.dentist,
            "state": "active",
            "ageGroup": "adult",
            "phone": "11911112222",
        }
        status, problem = f.client.request(
            path, "PUT", dict(body, dentistId=f.other_dentist)
        )
        self.assertEqual((status, problem.get("code")), (409, "dentist_changed"))
        self.assertEqual(
            f.client.request(path, "PUT", dict(body, state="inactive"))[0], 200
        )
        self.assertEqual(reception.request(path, "PUT", body)[0], 403)
        status, problem = f.client.request("/quotes", "POST", f.context())
        self.assertEqual((status, problem.get("code")), (400, "invalid_quote_context"))
        self.assertEqual(f.client.request(path, "PUT", body)[0], 200)
        self.assertEqual(f.client.request("/quotes", "POST", f.context())[0], 200)

    def test_PA_05_card_edits_clear_replace_or_retain_only_for_the_selected_plan(self):
        f = ClinicFixture()
        client = f.client
        status, insurer = client.request(
            "/insurers", "POST", {"name": "Operadora QA", "active": True}
        )
        self.assertEqual(status, 201, insurer)
        plans = []
        for name in ("Plano A", "Plano B"):
            status, plan = client.request(
                "/insurance-plans",
                "POST",
                {
                    "name": name,
                    "insurerId": insurer["id"],
                    "active": True,
                },
            )
            self.assertEqual(status, 201, plan)
            plans.append(plan["id"])
        body = {"name": "Paciente A", "dentistId": f.dentist, "planId": plans[0]}
        status, saved = client.request("/patients", "POST", body)
        self.assertEqual(status, 201, saved)
        path = f"/patients/{saved['id']}"
        for changes, card in (
            ({"card": "TESTE-123"}, "TESTE-123"),
            ({}, "TESTE-123"),
            ({"clearCard": True}, None),
            ({"card": "TESTE-456"}, "TESTE-456"),
            ({"planId": plans[1]}, None),
            ({"planId": None}, None),
        ):
            with self.subTest(changes=changes):
                self.assertEqual(
                    client.request(path, "PUT", dict(body, **changes))[0], 200
                )
                self.assertEqual(client.request(path)[1]["card"], card)
        status, problem = client.request(
            path, "PUT", dict(body, card="TESTE-123", clearCard=True)
        )
        self.assertEqual((status, problem.get("code")), (400, "invalid_patient"))
        self.assertIsNone(client.request(path)[1]["card"])

    def test_PA_05_patient_keeps_historical_card_when_plan_is_inactivated(self):
        f = ClinicFixture()
        client = f.client
        status, insurer = client.request(
            "/insurers", "POST", {"name": "Operadora QA", "active": True}
        )
        self.assertEqual(status, 201, insurer)
        plan_data = {"name": "Plano", "insurerId": insurer["id"], "active": True}
        status, plan = client.request("/insurance-plans", "POST", plan_data)
        self.assertEqual(status, 201, plan)
        data = {"name": "Paciente QA", "dentistId": f.dentist, "planId": plan["id"]}
        status, created = client.request(
            "/patients", "POST", dict(data, card="QA-HIST")
        )
        self.assertEqual(status, 201, created)
        path = f"/patients/{created['id']}"
        self.assertEqual(
            client.request(
                f"/insurance-plans/{plan['id']}", "PUT", dict(plan_data, active=False)
            )[0],
            204,
        )
        status, problem = client.request(
            "/price-tables",
            "POST",
            {
                "name": "Convênio",
                "scope": "insurance",
                "planId": plan["id"],
                "active": True,
            },
        )
        self.assertEqual((status, problem.get("code")), (400, "inactive_plan"))
        self.assertEqual(
            client.request(path, "PUT", dict(data, name="Nome atualizado"))[0], 200
        )
        self.assertEqual(client.request(path)[1]["card"], "QA-HIST")
        status, problem = client.request(path, "PUT", dict(data, card="QA-NEW"))
        self.assertEqual((status, problem.get("code")), (400, "inactive_plan"))
        self.assertEqual(client.request(path)[1]["card"], "QA-HIST")
        status, problem = client.request(
            path, "PUT", dict(data, planId=None, card="QA-NEW")
        )
        self.assertEqual((status, problem.get("code")), (400, "invalid_patient"))
        self.assertEqual(client.request(path)[1]["card"], "QA-HIST")

    def test_PA_10_admin_can_extend_another_authors_note_but_parent_must_exist(self):
        f = ClinicFixture()
        notes = f"/patients/{f.patient}/notes"
        author, _, _ = f.actor_client("dentist", f.dentist)
        status, original = author.request(notes, "POST", {"body": "Nota"})
        self.assertEqual(status, 201, original)
        self.assertEqual(
            f.client.request(
                notes, "POST", {"body": "Órfão", "parentId": str(uuid4())}
            )[0],
            404,
        )
        self.assertEqual(
            f.client.request(
                notes,
                "POST",
                {"body": "Adendo administrativo", "parentId": original["id"]},
            )[0],
            201,
        )
        self.assertCountEqual(
            [(item["body"], item["parentId"]) for item in f.client.request(notes)[1]],
            [("Nota", None), ("Adendo administrativo", original["id"])],
        )

    def test_PA_10_original_author_can_append_a_correction_without_editing_history(
        self,
    ):
        clinic = ClinicFixture()
        notes = f"/patients/{clinic.patient}/notes"
        author, _, _ = clinic.actor_client("dentist", clinic.dentist)
        original_body = "Registro sintético original"
        status, original = author.request(notes, "POST", {"body": original_body})
        self.assertEqual(status, 201, original)
        correction = "Correção pelo titular"
        status, added = author.request(
            notes, "POST", {"body": correction, "parentId": original["id"]}
        )
        self.assertEqual(status, 201, added)
        self.assertEqual(
            {
                item["id"]: (item["body"], item["parentId"])
                for item in author.request(notes)[1]
            },
            {
                original["id"]: (original_body, None),
                added["id"]: (correction, original["id"]),
            },
        )


class CatalogDecisionContract(unittest.TestCase):
    def test_PC_08_catalog_rejects_missing_updates_and_inactive_plan_parent(self):
        f = ClinicFixture()
        client = f.client
        insurer = {"name": "Operadora", "active": False}
        status, saved = client.request("/insurers", "POST", insurer)
        self.assertEqual(status, 201, saved)
        plan = {"name": "Plano", "insurerId": saved["id"]}
        status, problem = client.request(
            "/insurance-plans", "POST", dict(plan, active=True)
        )
        self.assertEqual((status, problem.get("code")), (400, "inactive_insurer"))
        self.assertEqual(
            client.request("/insurance-plans", "POST", dict(plan, active=False))[0], 201
        )
        nonexistent = str(uuid4())
        self.assertEqual(
            client.request(f"/insurers/{nonexistent}", "PUT", insurer)[0], 404
        )
        self.assertEqual(
            client.request(f"/insurance-plans/{nonexistent}", "PUT", plan)[0], 404
        )
        self.assertEqual(
            client.request(
                "/insurance-plans", "POST", dict(plan, insurerId=nonexistent)
            )[0],
            404,
        )
        self.assertEqual(len(client.request("/insurance-plans")[1]), 1)

    def test_PC_06_procedure_eligibility_rejects_invalid_references_without_changing_catalog(
        self,
    ):
        f = ClinicFixture()
        client = f.client
        original = client.request("/procedures")
        missing = str(uuid4())
        body = {
            "name": "Procedimento",
            "code": "QA",
            "duration": 30,
            "basePrice": 10,
            "active": True,
        }
        status, problem = client.request(
            "/procedures", "POST", dict(body, dentistIds=[missing])
        )
        self.assertEqual((status, problem.get("code")), (400, "invalid_eligibility"))
        self.assertEqual(
            client.request("/procedures", "POST", dict(body, specialtyId=missing))[0],
            404,
        )
        self.assertEqual(client.request(f"/procedures/{missing}", "PUT", body)[0], 404)
        self.assertEqual(client.request("/procedures"), original)

    def test_AT_03_dentist_dashboard_scopes_totals_and_hides_setup(self):
        f = ClinicFixture()
        dentist, _, _ = f.actor_client("dentist", f.other_dentist)
        route = "/dashboard/summary"
        status, scoped = dentist.request(route)
        self.assertEqual(status, 200, scoped)
        self.assertEqual(
            (scoped["metrics"]["patients"], scoped["metrics"]["dentists"]), (0, 1)
        )
        self.assertIsNone(scoped["setup"])
        unrestricted = f.client.request(route)[1]
        self.assertEqual(
            (unrestricted["metrics"]["patients"], unrestricted["metrics"]["dentists"]),
            (1, 2),
        )
        self.assertTrue(unrestricted["setup"]["units"])

    def test_AT_03_dashboard_projects_today_appointments_within_role_and_clinic_scope(
        self,
    ):
        own, foreign = ClinicFixture(), ClinicFixture()
        own_dentist, _, _ = own.actor_client("dentist", own.dentist)
        other_dentist, _, _ = own.actor_client("dentist", own.other_dentist)
        booked = []
        for fixture in (own, foreign):
            status, availability = fixture.availability()
            self.assertEqual(status, 200, availability)
            status, appointment = fixture.client.request(
                "/appointments",
                "POST",
                {
                    "context": fixture.context(),
                    "start": availability["slots"][0]["start"],
                    "quoteKey": availability["quote"]["key"],
                },
            )
            self.assertEqual(status, 201, appointment)
            booked.append(appointment["id"])
        postgres(f"""
            UPDATE odonto.appointments SET
                starts_at=(date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') +
                           interval '12 hours') AT TIME ZONE 'America/Sao_Paulo',
                ends_at=(date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') +
                         interval '12 hours 30 minutes') AT TIME ZONE 'America/Sao_Paulo',
                busy_start=(date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') +
                            interval '12 hours') AT TIME ZONE 'America/Sao_Paulo',
                busy_end=(date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') +
                          interval '12 hours 30 minutes') AT TIME ZONE 'America/Sao_Paulo'
            WHERE id IN ('{booked[0]}','{booked[1]}');
            """)
        for client in (own.client, own_dentist):
            status, dashboard = client.request("/dashboard/summary")
            self.assertEqual(status, 200, dashboard)
            self.assertEqual(dashboard["metrics"]["today"], 1)
            (appointment,) = dashboard["appointments"]
            self.assertEqual(appointment["id"], booked[0])
            self.assertEqual(appointment["status"], "scheduled")
            self.assertEqual(
                (appointment["patient"], appointment["dentist"], appointment["unit"]),
                ("Paciente QA", "Dentista A", "Unidade QA"),
            )
        self.assertEqual(
            other_dentist.request("/dashboard/summary")[1]["appointments"], []
        )


class PrivacyDecisionContract(unittest.TestCase):
    def test_GV_07_expiry_cleanup_preserves_live_artifacts_and_privacy_protocols(self):
        clinic = ClinicFixture()
        old, live = (str(uuid4()) for _ in range(2))
        result = postgres(f"""
            BEGIN;
            INSERT INTO odonto.privacy_requests (id, clinic_id, patient_ids, kind, status)
            VALUES ('{old}', '{clinic.clinic}', ARRAY['{clinic.patient}'::uuid], 'access', 'verified'),
                   ('{live}', '{clinic.clinic}', ARRAY['{clinic.patient}'::uuid], 'access', 'verified');
            INSERT INTO odonto.privacy_exports (request_id, clinic_id, protected_payload, expires_at)
            VALUES ('{old}', '{clinic.clinic}', 'synthetic-expired', now()),
                   ('{live}', '{clinic.clinic}', 'synthetic-live', now() + interval '1 minute');
            INSERT INTO odonto.account_links (token_hash, user_id, purpose, expires_at, created_at)
            VALUES ('{old}', '{clinic.actor}', 'reset', now(), now() - interval '30 minutes'),
                   ('{live}', '{clinic.actor}', 'invite', now() + interval '1 hour', now());
            INSERT INTO odonto.mfa_challenges (user_id, token_hash, expires_at)
            VALUES ('{clinic.actor}', '{old}', now());
            INSERT INTO odonto.sessions (token_hash, user_id, expires_at)
            VALUES ('{old}', '{clinic.actor}', now());
            INSERT INTO odonto.recovery_requests (id, email, requested_at)
            VALUES ('{old}', '{old}@example.test', now() - interval '1 hour'),
                   ('{live}', '{live}@example.test', now());
            INSERT INTO odonto.mail_outbox
                (id, recipient, subject, protected_body, next_attempt_at, expires_at)
            VALUES ('{old}', '{old}@example.test', 'QA', 'expired', now(), now()),
                   ('{live}', '{live}@example.test', 'QA', 'live', now(), now() + interval '1 hour');
            DO $$ BEGIN
              PERFORM odonto.purge_transient_data(now());
              PERFORM odonto.purge_transient_data(now());
            END $$;
            SELECT
              (SELECT count(*) FROM odonto.privacy_requests WHERE id IN ('{old}', '{live}')),
              (SELECT count(*) FROM odonto.privacy_exports WHERE request_id = '{live}'),
              (SELECT count(*) FROM odonto.privacy_exports WHERE request_id = '{old}'),
              (SELECT count(*) FROM odonto.account_links WHERE token_hash = '{live}'),
              (SELECT count(*) FROM odonto.account_links WHERE token_hash = '{old}'),
              (SELECT count(*) FROM odonto.mfa_challenges WHERE token_hash = '{old}'),
              (SELECT count(*) FROM odonto.sessions WHERE token_hash = '{old}'),
              (SELECT count(*) FROM odonto.recovery_requests WHERE id = '{old}'),
              (SELECT count(*) FROM odonto.recovery_requests WHERE id = '{live}'),
              (SELECT count(*) FROM odonto.mail_outbox WHERE id = '{old}'),
              (SELECT count(*) FROM odonto.mail_outbox WHERE id = '{live}');
            ROLLBACK;
        """)
        self.assertEqual(result, "2|1|0|1|0|0|0|0|1|0|1")

    def test_GV_03_privacy_rejects_invalid_purpose_and_unknown_subject(self):
        f = ClinicFixture()
        path = "/privacy/requests"
        for body, expected in (
            (
                {"kind": "unsupported", "patientIds": [f.patient]},
                (400, "invalid_privacy_request"),
            ),
            ({"kind": "access"}, (400, "invalid_privacy_request")),
            ({"kind": "correction", "patientIds": [str(uuid4())]}, (404, "not_found")),
        ):
            with self.subTest(body=body):
                status, problem = f.client.request(path, "POST", body)
                self.assertEqual((status, problem.get("code")), expected)
        self.assertEqual(f.client.request(path), (200, []))

    def test_GV_04_verification_and_resolution_have_explicit_lifecycle(self):
        f = ClinicFixture()
        client = f.client
        path = "/privacy/requests"
        status, opened = client.request(
            path, "POST", {"kind": "retention", "patientIds": [f.patient]}
        )
        self.assertEqual(status, 201, opened)
        item = f"{path}/{opened['id']}"
        for route, body, expected in (
            (
                item + "/verify",
                {"identityVerified": False},
                (400, "identity_unverified"),
            ),
            (
                item + "/resolve",
                {"resolution": "Desfecho"},
                (409, "privacy_not_verified"),
            ),
            (
                f"{path}/{uuid4()}/verify",
                {"identityVerified": True},
                (404, "not_found"),
            ),
        ):
            with self.subTest(route=route):
                status, problem = client.request(route, "POST", body)
                self.assertEqual((status, problem.get("code")), expected)
        self.assertEqual(client.request(path)[1][0]["status"], "open")
        self.assertEqual(
            client.request(item + "/verify", "POST", {"identityVerified": True})[0], 204
        )
        self.assertEqual(
            client.request(item + "/verify", "POST", {"identityVerified": True})[1][
                "code"
            ],
            "invalid_privacy_state",
        )
        self.assertEqual(
            client.request(item + "/resolve", "POST", {"resolution": "Concluído"})[0],
            204,
        )
        self.assertEqual(client.request(path)[1][0]["status"], "resolved")

    def test_GV_09_support_requires_an_operator_and_duration_in_range(self):
        f = ClinicFixture()
        client = f.client
        path = "/clinic/support-grants"
        body = {
            "operatorEmail": "missing@example.test",
            "ticket": "QA",
            "purpose": "Revisar erro",
        }
        for minutes, expected in ((0, 400), (241, 400), (240, 404)):
            with self.subTest(minutes=minutes):
                self.assertEqual(
                    client.request(path, "POST", dict(body, minutes=minutes))[0],
                    expected,
                )
        self.assertEqual(client.request(f"{path}/{uuid4()}/revoke", "POST")[0], 404)
        self.assertEqual(client.request(path), (200, []))
