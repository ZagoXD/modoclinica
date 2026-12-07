"""Booking transitions, availability and schedule block decisions."""

from datetime import datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor
import json
import unittest
from urllib.parse import urlencode
from uuid import uuid4

from contract_clinic import ClinicFixture
from stack_sql import postgres, postgres_transaction, wait_for_postgres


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

    def test_AT_06_edit_records_previous_and_new_booking_origin(self):
        f = ClinicFixture()
        body, saved = self.book(f, f.context())
        path = f"/appointments/{saved['id']}"
        status, updated = f.client.request(path, "PUT", dict(body, source="phone"))
        self.assertEqual(status, 200, updated)
        self.assertEqual(
            (updated["amount"], updated["start"], updated["source"]),
            (saved["amount"], saved["start"], "phone"),
        )
        history_status, history = f.client.request(path + "/history")
        self.assertEqual(history_status, 200, history)
        self.assertEqual([event["action"] for event in history], ["created", "edited"])
        event = history[-1]
        self.assertEqual(event["actorId"], f.actor)
        self.assertIsNotNone(
            event["prior"], "History must preserve the previous booking source"
        )
        self.assertIsNotNone(
            event["updated"], "History must include the new booking source"
        )
        self.assertEqual(
            (
                json.loads(event["prior"])["source"],
                json.loads(event["updated"])["source"],
            ),
            ("manual", "phone"),
        )

    def test_AG_05_filter_by_patient_returns_only_the_matching_booking(self):
        f = ClinicFixture()
        _, saved = self.book(f, f.context())
        status, second = f.client.request(
            "/patients",
            "POST",
            {
                "name": "Outro cadastro",
                "dentistId": f.dentist,
            },
        )
        self.assertEqual(status, 201, second)
        start = datetime.fromisoformat(saved["start"].replace("Z", "+00:00"))
        interval = {
            "from": (start - timedelta(hours=1)).isoformat(),
            "until": (start + timedelta(hours=1)).isoformat(),
        }
        for patient, expected in ((f.patient, [saved]), (second["id"], [])):
            with self.subTest(patient=patient):
                params = urlencode(dict(interval, patientId=patient))
                self.assertEqual(
                    f.client.request(f"/appointments?{params}"), (200, expected)
                )

    def test_AG_03_block_over_existing_visit_is_refused_without_consuming_slot(self):
        f = ClinicFixture()
        _, saved = self.book(f, f.context())
        status, problem = f.client.request(
            "/schedule-blocks",
            "POST",
            {
                "dentistId": f.dentist,
                "unitId": f.unit,
                "reason": "Bloqueio QA",
                "start": saved["start"],
                "end": saved["end"],
            },
        )
        self.assertEqual((status, problem.get("code")), (409, "occupied_block"))
        params = urlencode(
            {"dentistId": f.dentist, "from": saved["start"], "until": saved["end"]}
        )
        self.assertEqual(f.client.request(f"/schedule-blocks?{params}"), (200, []))
        self.assertEqual(f.client.request(f"/appointments/{saved['id']}"), (200, saved))

    def test_AG_06_exclusion_constraint_resolves_a_late_conflict_without_side_effects(
        self,
    ):
        fixture = ClinicFixture()
        status, options = fixture.availability()
        self.assertEqual(status, 200, options)
        slot = options["slots"][0]
        body = {
            "context": fixture.context(),
            "start": slot["start"],
            "quoteKey": options["quote"]["key"],
        }
        winner_id = uuid4()
        lock_name = f"booking-{winner_id}"

        with (
            ThreadPoolExecutor(max_workers=1) as pool,
            postgres_transaction() as execute,
        ):
            execute(
                f"SET application_name = '{lock_name}'; "
                "LOCK TABLE odonto.appointments IN SHARE MODE;"
            )
            wait_for_postgres(
                "SELECT EXISTS (SELECT 1 FROM pg_locks l JOIN pg_stat_activity a USING (pid) "
                "WHERE l.relation = 'odonto.appointments'::regclass AND l.mode = 'ShareLock' "
                f"AND l.granted AND a.application_name = '{lock_name}');",
                "The test transaction did not lock appointments",
            )
            contender = pool.submit(
                fixture.client.request, "/appointments", "POST", body
            )
            wait_for_postgres(
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' "
                "AND query LIKE 'INSERT INTO odonto.appointments%');",
                "The API had not reached INSERT after checking availability",
            )
            execute(f"""
                INSERT INTO odonto.appointments (
                    id, clinic_id, dentist_id, unit_id, patient_id, procedure_id, mode,
                    starts_at, ends_at, busy_start, busy_end, duration, amount,
                    currency, price_source, status, source
                )
                VALUES (
                    '{winner_id}', '{fixture.clinic}', '{fixture.dentist}', '{fixture.unit}',
                    '{fixture.patient}', '{fixture.procedure}', 'private',
                    '{slot["start"]}', '{slot["end"]}', '{slot["start"]}', '{slot["end"]}',
                    30, 100, 'BRL', 'procedure', 'scheduled', 'manual'
                );
                COMMIT;
                """)
            status, problem = contender.result(timeout=8)

        self.assertEqual((status, problem["code"]), (409, "slot_unavailable"))
        self.assertEqual(
            postgres(
                f"SELECT id FROM odonto.appointments WHERE clinic_id='{fixture.clinic}';"
            ),
            str(winner_id),
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.appointment_events WHERE clinic_id='{fixture.clinic}';"
            ),
            "0",
        )

    def test_EQ_16_inactivating_dentist_revokes_access_and_preserves_appointments(self):
        f = ClinicFixture()
        _, appointment = self.book(f, f.context())
        professional, _, _ = f.actor_client("dentist", f.dentist)
        colleague, _, _ = f.actor_client("dentist", f.other_dentist)
        self.assertEqual(professional.request("/auth/me")[0], 200)
        path = f"/dentists/{f.dentist}"
        status, _ = f.client.request(
            path,
            "PUT",
            {"name": "Dentista A", "cro": "001", "croUf": "SP", "state": "inactive"},
        )
        self.assertEqual(status, 204)
        self.assertEqual(professional.request("/auth/me")[0], 401)
        self.assertEqual(colleague.request("/auth/me")[0], 200)
        self.assertEqual(f.client.request(path)[1]["dentist"]["state"], "inactive")
        self.assertEqual(
            f.client.request(f"/appointments/{appointment['id']}"), (200, appointment)
        )
        status, problem = f.client.request("/quotes", "POST", f.context())
        self.assertEqual((status, problem.get("code")), (400, "invalid_assignment"))

    def test_AT_06_edit_requires_quote_on_context_change_and_audits_each_dimension(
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

    def test_AT_06_rescheduling_after_plan_change_uses_new_plan_and_updated_quote(self):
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

    def test_AG_04_dentist_removes_only_own_future_block(self):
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

    def test_AG_03_period_and_block_bounds_leave_schedule_unchanged(self):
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
