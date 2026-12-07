"""Expediente semanal da unidade e do dentista, pausas e motivo de dia sem horário."""

import unittest
from uuid import uuid4

from contract_clinic import ClinicFixture
from stack_sql import postgres


def other_weekday(weekday):
    return weekday % 7 + 1


class UnitWeekContract(unittest.TestCase):
    def test_EQ_22_unit_week_replaces_days_and_rejects_invalid_input(self):
        f = ClinicFixture()
        weekday = f.day.isoweekday()
        other = other_weekday(weekday)
        path = f"/units/{f.unit}/hours"
        rejected = {
            "invalid_weekday": [
                [
                    {"weekday": day % 7 + 1, "opens": 480, "closes": 600}
                    for day in range(8)
                ],
                [{"weekday": 1, "opens": 480, "closes": 600}] * 2,
                [{"weekday": 0, "opens": 480, "closes": 600}],
                [{"weekday": 8, "opens": 480, "closes": 600}],
            ],
            "invalid_hours": [[{"weekday": 1, "opens": 600, "closes": 500}]],
        }
        for code, cases in rejected.items():
            for days in cases:
                with self.subTest(code=code, days=len(days)):
                    status, error = f.client.request(path, "PUT", {"days": days})
                    self.assertEqual((status, error["code"]), (400, code))
        week = {
            "days": [
                {"weekday": weekday, "opens": 420, "closes": 1080},
                {"weekday": other, "opens": 540, "closes": 720},
            ]
        }
        reception, _, _ = f.actor_client("reception")
        self.assertEqual(reception.request(path, "PUT", week)[0], 403)
        self.assertEqual(
            f.client.request(f"/units/{uuid4()}/hours", "PUT", week)[0], 404
        )

        self.assertEqual(f.client.request(path, "PUT", week)[0], 204)
        weekly = {
            day["weekday"]: (day["opens"], day["closes"])
            for day in f.client.request(path)[1]["weekly"]
        }
        expected = {weekday: (420, 1080), other: (540, 720)}
        for day in range(1, 8):
            self.assertEqual(
                weekly.get(day, (None, None)), expected.get(day, (None, None))
            )
        self.assertEqual(
            postgres(f"""
                SELECT count(*) FROM odonto.audit
                WHERE clinic_id='{f.clinic}' AND action='unit.hours.updated';
            """),
            "1",
        )

        # Sem dias, a unidade fica fechada a semana toda e a agenda diz por quê.
        self.assertEqual(f.client.request(path, "PUT", {})[0], 204)
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.unit_hours WHERE unit_id='{f.unit}';"
            ),
            "0",
        )
        self.assertEqual(f.availability()[1]["reason"], "unit_closed")

    def test_EQ_23_unit_dentists_lists_hours_and_scopes_the_dentist(self):
        f = ClinicFixture()
        weekday = f.day.isoweekday()
        path = f"/units/{f.unit}/dentists"
        status, team = f.client.request(path)
        self.assertEqual(status, 200)
        self.assertEqual(
            [(row["dentistId"], row["name"], row["state"]) for row in team],
            [
                (f.dentist, "Dentista A", "active"),
                (f.other_dentist, "Dentista B", "active"),
            ],
        )
        self.assertEqual(
            team[0]["hours"],
            [
                {
                    "unitId": f.unit,
                    "weekday": weekday,
                    "opens": 480,
                    "closes": 720,
                    "step": 30,
                    "breakStart": None,
                    "breakEnd": None,
                }
            ],
        )
        self.assertEqual(team[1]["hours"], [])

        reception, _, _ = f.actor_client("reception")
        self.assertEqual(len(reception.request(path)[1]), 2)
        dentist, _, _ = f.actor_client("dentist", f.dentist)
        self.assertEqual(
            [row["dentistId"] for row in dentist.request(path)[1]], [f.dentist]
        )
        self.assertEqual(f.client.request(f"/units/{uuid4()}/dentists")[0], 404)


class DentistWeekContract(unittest.TestCase):
    def test_EQ_20_dentist_week_validates_days_and_breaks(self):
        f = ClinicFixture()
        weekday = f.day.isoweekday()
        path = f"/dentists/{f.dentist}/units/{f.unit}/hours"

        def day(**changes):
            return {"weekday": weekday, "opens": 480, "closes": 720, **changes}

        rejected = {
            "invalid_hours": [
                {"step": 30, "days": [day(), day()]},
                {"step": 30, "days": [day(weekday=n % 7 + 1) for n in range(8)]},
                {"step": 3, "days": [day()]},
                {"step": 30, "days": [day(weekday=9)]},
                {"step": 30, "days": [day(opens=700, closes=600)]},
            ],
            "invalid_break": [
                {"step": 30, "days": [day(breakStart=600)]},
                {"step": 30, "days": [day(breakEnd=660)]},
                {"step": 30, "days": [day(breakStart=480, breakEnd=540)]},
                {"step": 30, "days": [day(breakStart=600, breakEnd=600)]},
                {"step": 30, "days": [day(breakStart=600, breakEnd=720)]},
            ],
        }
        for code, cases in rejected.items():
            for index, body in enumerate(cases):
                with self.subTest(code=code, case=index):
                    status, error = f.client.request(path, "PUT", body)
                    self.assertEqual((status, error["code"]), (400, code))
        self.assertEqual(
            postgres(f"""
                SELECT opens, closes, break_start IS NULL FROM odonto.dentist_hours
                WHERE dentist_id='{f.dentist}';
            """),
            "480|720|t",
        )

    def test_EQ_20_dentist_week_stays_inside_the_unit_week(self):
        f = ClinicFixture()
        weekday = f.day.isoweekday()
        closed = other_weekday(weekday)
        missing = other_weekday(closed)
        postgres(f"""
            INSERT INTO odonto.unit_hours (clinic_id,unit_id,weekday,opens,closes)
                VALUES ('{f.clinic}','{f.unit}',{closed},NULL,NULL);
        """)
        path = f"/dentists/{f.dentist}/units/{f.unit}/hours"
        outside = [
            {"weekday": missing, "opens": 480, "closes": 720},
            {"weekday": closed, "opens": 480, "closes": 720},
            {"weekday": weekday, "opens": 420, "closes": 720},
            {"weekday": weekday, "opens": 480, "closes": 780},
        ]
        for index, day in enumerate(outside):
            with self.subTest(case=index):
                status, error = f.client.request(
                    path, "PUT", {"step": 30, "days": [day]}
                )
                self.assertEqual((status, error["code"]), (400, "outside_unit_hours"))
        week = {"step": 30, "days": [{"weekday": weekday, "opens": 480, "closes": 720}]}
        self.assertEqual(
            f.client.request(
                f"/dentists/{f.dentist}/units/{uuid4()}/hours", "PUT", week
            )[0],
            404,
        )
        reception, _, _ = f.actor_client("reception")
        self.assertEqual(reception.request(path, "PUT", week)[0], 403)

    def test_EQ_20_dentist_week_break_removes_slots_and_empty_week_clears(self):
        f = ClinicFixture()
        weekday = f.day.isoweekday()
        path = f"/dentists/{f.dentist}/units/{f.unit}/hours"
        week = {
            "step": 30,
            "days": [
                {
                    "weekday": weekday,
                    "opens": 480,
                    "closes": 720,
                    "breakStart": 600,
                    "breakEnd": 660,
                }
            ],
        }
        self.assertEqual(f.client.request(path, "PUT", week)[0], 204)
        status, availability = f.availability()
        self.assertEqual(status, 200)
        self.assertEqual(
            (len(availability["slots"]), availability["reason"]), (6, None)
        )
        hours = f.client.request(f"/dentists/{f.dentist}")[1]["hours"]
        self.assertEqual(
            [(row["breakStart"], row["breakEnd"]) for row in hours], [(600, 660)]
        )

        self.assertEqual(f.client.request(path, "PUT", {"step": 30})[0], 204)
        self.assertEqual(f.client.request(f"/dentists/{f.dentist}")[1]["hours"], [])
        status, availability = f.availability()
        self.assertEqual(
            (status, availability["slots"], availability["reason"]),
            (200, [], "dentist_off"),
        )

    def test_EQ_20_EQ_21_single_day_hours_and_removal(self):
        f = ClinicFixture()
        weekday = f.day.isoweekday()
        day_path = f"/dentists/{f.dentist}/units/{f.unit}/hours/{weekday}"
        lunch = {
            "opens": 480,
            "closes": 720,
            "step": 30,
            "breakStart": 540,
            "breakEnd": 570,
        }
        self.assertEqual(f.client.request(day_path, "PUT", lunch)[0], 204)
        self.assertEqual(len(f.availability()[1]["slots"]), 7)
        status, error = f.client.request(day_path, "PUT", dict(lunch, opens=420))
        self.assertEqual((status, error["code"]), (400, "outside_unit_hours"))
        unknown = f"/dentists/{f.dentist}/units/{uuid4()}/hours/{weekday}"
        self.assertEqual(f.client.request(unknown, "PUT", lunch)[0], 404)

        base = f"/dentists/{f.dentist}/units/{f.unit}/hours"
        status, error = f.client.request(base + "/0", "DELETE")
        self.assertEqual((status, error["code"]), (400, "invalid_hours"))
        self.assertEqual(f.client.request(unknown, "DELETE")[0], 404)
        other = f"{base}/{other_weekday(weekday)}"
        self.assertEqual(f.client.request(other, "DELETE")[0], 404)
        reception, _, _ = f.actor_client("reception")
        self.assertEqual(reception.request(day_path, "DELETE")[0], 403)
        self.assertEqual(f.client.request(day_path, "DELETE")[0], 204)
        self.assertEqual(f.availability()[1]["reason"], "dentist_off")
        self.assertEqual(
            postgres(f"""
                SELECT count(*) FROM odonto.audit
                WHERE clinic_id='{f.clinic}' AND action='dentist.hours.removed';
            """),
            "1",
        )


class AvailabilityReasonContract(unittest.TestCase):
    def test_AG_01_empty_day_reports_closed_unit_no_overlap_and_full_agenda(self):
        f = ClinicFixture()
        status, open_day = f.availability()
        self.assertEqual(
            (status, len(open_day["slots"]), open_day["reason"]), (200, 8, None)
        )

        exception = f"/units/{f.unit}/exceptions/{f.day.isoformat()}"
        self.assertEqual(
            f.client.request(exception, "PUT", {"opens": 780, "closes": 900})[0], 204
        )
        status, shifted = f.availability()
        self.assertEqual(
            (status, shifted["slots"], shifted["reason"]), (200, [], "no_overlap")
        )
        self.assertEqual(
            f.client.request(exception, "PUT", {"opens": None, "closes": None})[0], 204
        )
        self.assertEqual(f.availability()[1]["reason"], "unit_closed")
        self.assertEqual(f.client.request(exception, "DELETE")[0], 204)

        slots = open_day["slots"]
        block = {
            "dentistId": f.dentist,
            "unitId": f.unit,
            "start": slots[0]["start"],
            "end": slots[-1]["end"],
            "reason": "Dia inteiro QA",
        }
        self.assertEqual(f.client.request("/schedule-blocks", "POST", block)[0], 201)
        status, full = f.availability()
        self.assertEqual((status, full["slots"], full["reason"]), (200, [], "full"))
