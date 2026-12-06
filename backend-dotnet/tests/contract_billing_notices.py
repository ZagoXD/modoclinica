"""BIL-05 notices in the simulator's local calendar and role scope."""

from time import monotonic, sleep
from unittest import TestCase
from uuid import uuid4

from contract_clinic import ClinicFixture
from stack_sql import postgres


def notices(clinic):
    return [
        entry
        for entry in clinic.request("/notifications")[1]
        if entry["kind"].startswith("billing_grace_")
    ]


def await_notice(clinic, kind, timeout=20):
    deadline = monotonic() + timeout
    while True:
        current = notices(clinic)
        if [entry["kind"] for entry in current] == [kind] or monotonic() > deadline:
            return current
        sleep(0.25)


class BillingNoticeContract(TestCase):
    def test_BIL_05_notifies_admin_once_per_selected_day_in_the_clinic_timezone(self):
        examples = {offset: ClinicFixture() for offset in (-1, 0, 1, 3, 7, 8)}
        demo = ClinicFixture()
        inactive = ClinicFixture()
        windows_zone = ClinicFixture()
        reception, _, _ = examples[0].actor_client("reception")
        inactive_admin, inactive_user, _ = examples[0].actor_client("admin")
        values = ",".join(
            f"('{record.clinic}'::uuid,{offset})" for offset, record in examples.items()
        )
        postgres(f"""
            BEGIN;
            UPDATE odonto.users SET active=false WHERE id='{inactive_user}';
            UPDATE odonto.clinics SET time_zone=CASE
                WHEN (now() AT TIME ZONE 'Pacific/Kiritimati')::date <> (now() AT TIME ZONE 'UTC')::date
                THEN 'Pacific/Kiritimati' ELSE 'Pacific/Honolulu' END
                WHERE id IN ({",".join(f"'{e.clinic}'" for e in examples.values())});
            UPDATE odonto.subscriptions s SET overdue_since=(now() AT TIME ZONE c.time_zone)::date-offsets.days
                FROM odonto.clinics c, (VALUES {values}) offsets(id,days)
                WHERE c.id=offsets.id AND s.clinic_id=c.id;
            UPDATE odonto.clinics SET state='inactive' WHERE id='{inactive.clinic}';
            UPDATE odonto.clinics SET time_zone='E. South America Standard Time'
                WHERE id='{windows_zone.clinic}';
            UPDATE odonto.subscriptions SET overdue_since=(now() AT TIME ZONE 'America/Sao_Paulo')::date
                WHERE clinic_id='{windows_zone.clinic}';
            UPDATE odonto.subscriptions SET is_demonstration=true WHERE clinic_id='{demo.clinic}';
            UPDATE odonto.subscriptions SET overdue_since=(now() AT TIME ZONE 'America/Sao_Paulo')::date
                WHERE clinic_id IN ('{inactive.clinic}','{demo.clinic}');
            COMMIT;
            """)

        for offset in (0, 3, 7):
            current = await_notice(examples[offset].client, f"billing_grace_{offset}")
            self.assertEqual(
                [entry["kind"] for entry in current], [f"billing_grace_{offset}"]
            )
            self.assertIsNone(current[0].get("appointmentId"))
        for offset in (-1, 1, 8):
            self.assertEqual(notices(examples[offset].client), [])
        self.assertEqual(len(await_notice(windows_zone.client, "billing_grace_0")), 1)

        self.assertEqual(notices(reception), [])
        self.assertEqual(inactive_admin.request("/notifications")[0], 401)
        self.assertEqual(
            postgres(f"""
                SELECT count(*) FROM odonto.notifications
                WHERE user_id='{inactive_user}' OR clinic_id IN ('{inactive.clinic}','{demo.clinic}');
                """),
            "0",
        )
        # A newly eligible admin proves the worker reran without duplicating the existing admin's unread notice.
        other_admin, _, _ = examples[0].actor_client("admin")
        self.assertEqual(len(await_notice(other_admin, "billing_grace_0")), 1)
        self.assertEqual(len(notices(examples[0].client)), 1)

        operator, _, _ = examples[0].actor_client("operator")
        self.assertEqual(
            operator.request(
                f"/operations/clinics/{examples[0].clinic}/subscription",
                "PUT",
                {"eventId": str(uuid4()), "sequence": 1, "plan": "clinic"},
            )[0],
            200,
        )
        after_payment, _, _ = examples[0].actor_client("admin")
        waiting, _, _ = windows_zone.actor_client("admin")
        self.assertEqual(len(await_notice(waiting, "billing_grace_0")), 1)
        self.assertEqual(notices(after_payment), [])
        self.assertEqual(len(notices(examples[0].client)), 1)
