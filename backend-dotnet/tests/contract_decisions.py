"""Boundary and failure decisions across the clinic administration API."""

from datetime import datetime, timedelta, timezone
import unittest
from urllib.parse import urlencode
from uuid import uuid4

from contract_clinic import ClinicFixture
from stack_sql import postgres


class ClinicConfigurationContract(unittest.TestCase):
    def test_CL_01_settings_reject_invalid_defaults_without_persisting(self):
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

    def test_CL_01_missing_units_and_specialties_cannot_be_updated(self):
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

    def test_CL_01_dentist_registration_validates_status_cro_and_buffers(self):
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

    def test_CL_01_dentist_activation_requires_assignment_cro_and_active_specialty(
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

    def test_EQ_08_dentist_hours_require_valid_weekday_step_and_assigned_unit(self):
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
    def test_PC_08_tables_require_exactly_the_target_for_their_scope(self):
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

    def test_PC_08_tables_respect_tenant_and_inactive_dentist(self):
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

    def test_PC_09_price_line_bounds_and_missing_targets_preserve_previous_price(self):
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

    def test_CL_07_quote_rejects_mismatched_dentist_invalid_mode_and_missing_procedure(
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
    def test_PA_06_active_minor_keeps_the_only_legal_responsible_on_rejected_edit(self):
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

    def test_PA_03_only_admin_can_reactivate_and_patient_cannot_be_transferred(self):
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

    def test_PA_08_card_edits_clear_replace_or_retain_only_for_the_selected_plan(self):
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


class CatalogDecisionContract(unittest.TestCase):
    def test_PC_01_catalog_rejects_missing_updates_and_inactive_plan_parent(self):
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

    def test_PC_04_procedure_eligibility_rejects_invalid_references_without_changing_catalog(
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

    def test_CL_10_dentist_dashboard_scopes_totals_and_hides_setup(self):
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


class PrivacyDecisionContract(unittest.TestCase):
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


class ScheduleDecisionContract(unittest.TestCase):
    def book(self, f, context):
        status, options = f.client.request(
            "/availability",
            "POST",
            {
                "context": context,
                "day": f.day.isoformat(),
            },
        )
        self.assertEqual(status, 200, options)
        body = {
            "context": context,
            "start": options["slots"][0]["start"],
            "quoteKey": options["quote"]["key"],
        }
        status, saved = f.client.request("/appointments", "POST", body)
        self.assertEqual(status, 201, saved)
        return body, saved

    def test_AT_02_edit_requires_quote_on_context_change_and_audits_each_dimension(
        self,
    ):
        for dimension in ("patient", "unit", "dentist", "procedure", "mode"):
            with self.subTest(dimension=dimension):
                f = ClinicFixture()
                changed = str(uuid4())
                weekday = f.day.isoweekday()
                context = f.context()
                candidate = f.context()
                if dimension == "patient":
                    status, patient = f.client.request(
                        "/patients",
                        "POST",
                        {
                            "name": "Outro paciente",
                            "dentistId": f.dentist,
                            "ageGroup": "adult",
                            "phone": "11922223333",
                            "state": "active",
                        },
                    )
                    self.assertEqual(status, 201, patient)
                    candidate["patientId"] = patient["id"]
                elif dimension == "unit":
                    postgres(f"""
                        INSERT INTO odonto.units (id,clinic_id,code,name,address,city,uf,active)
                        VALUES ('{changed}','{f.clinic}','QB','Outra unidade','Rua B','São Paulo','SP',true);
                        INSERT INTO odonto.unit_hours (clinic_id,unit_id,weekday,opens,closes)
                        VALUES ('{f.clinic}','{changed}',{weekday},480,720);
                        INSERT INTO odonto.dentist_units (clinic_id,dentist_id,unit_id)
                        VALUES ('{f.clinic}','{f.dentist}','{changed}');
                        INSERT INTO odonto.dentist_hours (clinic_id,dentist_id,unit_id,weekday,opens,closes,step)
                        VALUES ('{f.clinic}','{f.dentist}','{changed}',{weekday},480,720,30);
                    """)
                    candidate["unitId"] = changed
                elif dimension == "dentist":
                    candidate["dentistId"] = f.other_dentist
                elif dimension == "procedure":
                    status, procedure = f.client.request(
                        "/procedures",
                        "POST",
                        {
                            "code": "QB",
                            "name": "Procedimento alternativo",
                            "duration": 45,
                            "basePrice": 160,
                            "active": True,
                        },
                    )
                    self.assertEqual(status, 201, procedure)
                    candidate["procedureId"] = procedure["id"]
                else:
                    self.insured_patient(f, changed)
                    candidate["mode"] = "insurance"
                body, old = self.book(f, context)
                path = f"/appointments/{old['id']}"
                if dimension == "dentist":
                    # An administrator may edit the booking, but the patient must belong to the selected dentist.
                    status, problem = f.client.request(
                        path, "PUT", dict(body, context=candidate)
                    )
                    self.assertEqual(
                        (status, problem.get("code")), (400, "patient_dentist")
                    )
                    self.assertEqual(f.client.request(path), (200, old))
                    continue
                status, updated = f.client.request(
                    path, "PUT", dict(body, context=candidate, quoteKey="stale")
                )
                self.assertEqual((status, updated.get("code")), (409, "quote_changed"))
                self.assertEqual(f.client.request(path), (200, old))
                self.assertEqual(
                    [
                        event["action"]
                        for event in f.client.request(path + "/history")[1]
                    ],
                    ["created"],
                )
                quote = updated["quote"]
                status, saved = f.client.request(
                    path,
                    "PUT",
                    dict(
                        body,
                        context=candidate,
                        quoteKey=quote["key"],
                        source="in_person",
                    ),
                )
                self.assertEqual(status, 200, saved)
                for field, value in candidate.items():
                    self.assertEqual(saved[field], value)
                self.assertEqual(
                    (saved["amount"], saved["duration"], saved["source"]),
                    (quote["amount"], quote["duration"], "in_person"),
                )
                self.assertEqual(f.client.request(path), (200, saved))
                self.assertEqual(
                    [
                        event["action"]
                        for event in f.client.request(path + "/history")[1]
                    ],
                    ["created", "edited"],
                )

    def insured_patient(self, f, plan_id):
        client = f.client
        status, insurer = client.request(
            "/insurers", "POST", {"name": f"Operadora {plan_id}", "active": True}
        )
        self.assertEqual(status, 201, insurer)
        postgres(f"""
            INSERT INTO odonto.insurance_plans (id,clinic_id,insurer_id,name,active)
            VALUES ('{plan_id}','{f.clinic}','{insurer["id"]}','Plano QA',true);
            UPDATE odonto.patients SET plan_id='{plan_id}' WHERE id='{f.patient}';
        """)
        status, table = client.request(
            "/price-tables",
            "POST",
            {
                "name": "Convênio QA",
                "scope": "insurance",
                "planId": plan_id,
                "active": True,
            },
        )
        self.assertEqual(status, 201, table)
        self.assertEqual(
            client.request(
                f"/price-tables/{table['id']}/lines/{f.procedure}",
                "PUT",
                {
                    "amount": 70,
                    "duration": 30,
                    "active": True,
                },
            )[0],
            204,
        )

    def test_AT_02_insurance_change_refuses_restoration_and_preserves_history(self):
        f = ClinicFixture()
        self.insured_patient(f, str(uuid4()))
        _, saved = self.book(f, f.context(mode="insurance"))
        path = f"/appointments/{saved['id']}"
        status, cancelled = f.client.request(
            path + "/status", "POST", {"action": "cancel", "reason": "Solicitação"}
        )
        self.assertEqual(status, 200, cancelled)
        self.insured_patient(f, str(uuid4()))
        status, problem = f.client.request(
            path + "/status", "POST", {"action": "restore", "reason": "Retorno"}
        )
        self.assertEqual((status, problem.get("code")), (409, "plan_changed"))
        self.assertEqual(f.client.request(path), (200, cancelled))
        self.assertEqual(
            [event["action"] for event in f.client.request(path + "/history")[1]],
            ["created", "cancel"],
        )

    def test_AT_02_rescheduling_after_plan_change_uses_new_plan_and_updated_quote(self):
        f = ClinicFixture()
        original_plan = str(uuid4())
        new_plan = str(uuid4())
        self.insured_patient(f, original_plan)
        context = f.context(mode="insurance")
        body, saved = self.book(f, context)
        self.assertEqual(saved["planId"], original_plan)
        self.insured_patient(f, new_plan)
        status, available = f.client.request(
            "/availability",
            "POST",
            {
                "day": f.day.isoformat(),
                "context": context,
            },
        )
        self.assertEqual(status, 200, available)
        path = f"/appointments/{saved['id']}"
        moved = dict(body, start=available["slots"][0]["start"])
        status, problem = f.client.request(path, "PUT", moved)
        self.assertEqual((status, problem.get("code")), (409, "quote_changed"))
        self.assertEqual(f.client.request(path), (200, saved))
        self.assertEqual(problem["quote"]["planId"], new_plan)
        status, updated = f.client.request(
            path, "PUT", dict(moved, quoteKey=problem["quote"]["key"])
        )
        self.assertEqual(status, 200, updated)
        self.assertEqual(
            (updated["planId"], updated["start"]), (new_plan, moved["start"])
        )
        self.assertEqual(f.client.request(path), (200, updated))
        self.assertEqual(
            [event["action"] for event in f.client.request(path + "/history")[1]],
            ["created", "rescheduled"],
        )

    def test_AT_02_restoring_insured_visit_keeps_original_plan_and_price(self):
        f = ClinicFixture()
        plan = str(uuid4())
        self.insured_patient(f, plan)
        _, saved = self.book(f, f.context(mode="insurance"))
        path = f"/appointments/{saved['id']}"
        self.assertEqual(
            f.client.request(
                path + "/status", "POST", {"action": "cancel", "reason": "Solicitação"}
            )[0],
            200,
        )
        status, restored = f.client.request(
            path + "/status", "POST", {"action": "restore", "reason": "Retorno"}
        )
        self.assertEqual(status, 200, restored)
        self.assertEqual(
            (restored["status"], restored["planId"], restored["amount"]),
            ("scheduled", plan, saved["amount"]),
        )
        self.assertEqual(f.client.request(path), (200, restored))

    def test_CL_06_dentist_removes_only_own_future_block(self):
        f = ClinicFixture()
        start = datetime.now(timezone.utc) + timedelta(days=7)
        status, block = f.client.request(
            "/schedule-blocks",
            "POST",
            {
                "dentistId": f.dentist,
                "unitId": f.unit,
                "start": start.isoformat(),
                "end": (start + timedelta(hours=1)).isoformat(),
                "reason": "Bloqueio QA",
            },
        )
        self.assertEqual(status, 201, block)
        owner, _, _ = f.actor_client("dentist", f.dentist)
        other, _, _ = f.actor_client("dentist", f.other_dentist)
        path = f"/schedule-blocks/{block['id']}"
        self.assertEqual(other.request(path, "DELETE")[0], 404)
        self.assertEqual(owner.request(path, "DELETE")[0], 204)
        self.assertEqual(owner.request(path, "DELETE")[0], 404)

    def test_AT_02_missing_context_and_inactive_edit_leave_history_unchanged(self):
        f = ClinicFixture()
        client = f.client
        body, saved = self.book(f, f.context())
        path = f"/appointments/{saved['id']}"
        for route, method, payload, expected in (
            (
                "/appointments",
                "POST",
                dict(body, context=None),
                (400, "invalid_quote_context"),
            ),
            (path, "PUT", dict(body, context=None), (400, "invalid_quote_context")),
            (
                "/appointments",
                "POST",
                dict(body, source="unknown"),
                (400, "invalid_source"),
            ),
            (
                path + "/status",
                "POST",
                {"action": "unknown"},
                (400, "invalid_transition"),
            ),
            (
                "/availability",
                "POST",
                {"context": None, "day": f.day.isoformat()},
                (400, "invalid_quote_context"),
            ),
        ):
            with self.subTest(route=route, method=method):
                status, problem = client.request(route, method, payload)
                self.assertEqual((status, problem.get("code")), expected)
        self.assertEqual(
            client.request(
                path + "/status", "POST", {"action": "cancel", "reason": "Pedido"}
            )[0],
            200,
        )
        status, problem = client.request(path, "PUT", dict(body, notes="Não salvar"))
        self.assertEqual((status, problem.get("code")), (409, "invalid_transition"))
        self.assertIsNone(client.request(path)[1]["notes"])
        self.assertEqual(
            [event["action"] for event in client.request(path + "/history")[1]],
            ["created", "cancel"],
        )

    def test_CL_06_period_and_block_bounds_leave_schedule_unchanged(self):
        f = ClinicFixture()
        client = f.client
        start = datetime.now(timezone.utc) + timedelta(days=7)
        for route in ("/appointments", "/schedule-blocks"):
            for end in (start, start + timedelta(days=94)):
                with self.subTest(route=route, end=end):
                    params = urlencode(
                        {
                            "from": start.isoformat(),
                            "until": end.isoformat(),
                            "dentistId": f.dentist,
                        }
                    )
                    status, problem = client.request(f"{route}?{params}")
                    self.assertEqual(
                        (status, problem.get("code")), (400, "invalid_period")
                    )
        original = {"dentistId": f.dentist, "reason": "Bloqueio QA"}
        cases = (
            (start - timedelta(days=8), start, {}, (400, "invalid_block")),
            (start, start, {}, (400, "invalid_block")),
            (start, start + timedelta(days=367), {}, (400, "invalid_block")),
            (
                start,
                start + timedelta(hours=1),
                {"unitId": str(uuid4())},
                (404, "not_found"),
            ),
        )
        for begin, end, changes, expected in cases:
            with self.subTest(begin=begin, end=end, changes=changes):
                status, problem = client.request(
                    "/schedule-blocks",
                    "POST",
                    dict(
                        original,
                        start=begin.isoformat(),
                        end=end.isoformat(),
                        **changes,
                    ),
                )
                self.assertEqual((status, problem.get("code")), expected)
        status, saved = client.request(
            "/schedule-blocks",
            "POST",
            dict(
                original,
                start=start.isoformat(),
                end=(start + timedelta(hours=1)).isoformat(),
            ),
        )
        self.assertEqual(status, 201, saved)
        dentist, _, _ = f.actor_client("dentist", f.dentist)
        path = f"/schedule-blocks/{saved['id']}"
        postgres(f"""
            UPDATE odonto.schedule_blocks SET starts_at=now()-interval '2 hours',
                ends_at=now()-interval '1 hour' WHERE id='{saved["id"]}';
        """)
        self.assertEqual(dentist.request(path, "DELETE")[0], 403)
        self.assertEqual(client.request(path, "DELETE")[0], 204)
        self.assertEqual(client.request(path, "DELETE")[0], 404)
