"""Dedicated line pricing and state transitions, without calling Twilio."""

from concurrent.futures import ThreadPoolExecutor
from unittest import TestCase
from uuid import uuid4

from contract_clinic import ClinicFixture
from stack_sql import postgres


class PhoneLineContract(TestCase):
    path = "/clinic/whatsapp/line-orders"

    def test_WAP_04_quote_acceptance_and_provisioning_are_tenant_scoped(self):
        clinic = ClinicFixture()
        other = ClinicFixture()
        operator = clinic.actor_client("operator")[0]
        reception = clinic.actor_client("reception")[0]
        self.assertEqual(reception.request(self.path)[0], 403)
        self.assertEqual(clinic.client.request(self.path), (200, []))
        for area in ("1", "01", "ab"):
            self.assertEqual(
                clinic.client.request(self.path, "POST", {"areaCode": area})[1]["code"],
                "invalid_area_code",
            )

        status, line = clinic.client.request(self.path, "POST", {"areaCode": "16"})
        self.assertEqual((status, line["state"]), (200, "requested"))
        self.assertEqual(
            clinic.client.request(self.path, "POST", {"areaCode": "11"})[1]["code"],
            "line_order_exists",
        )
        identifier = line["id"]
        accept = f"{self.path}/{identifier}/accept"
        op_root = (
            f"/operations/clinics/{clinic.clinic}/whatsapp/line-orders/{identifier}"
        )
        self.assertEqual(
            other.client.request(accept, "POST", {"offerVersion": 0})[0], 404
        )
        self.assertEqual(other.client.request(self.path), (200, []))
        self.assertEqual(
            clinic.client.request(accept, "POST", {"offerVersion": 0})[1]["code"],
            "line_state_conflict",
        )
        self.assertEqual(clinic.client.request(op_root + "/quote", "POST")[0], 403)
        wrong_tenant = (
            f"/operations/clinics/{other.clinic}/whatsapp/line-orders/{identifier}"
        )
        self.assertEqual(operator.request(wrong_tenant + "/quote", "POST")[0], 404)

        _, offer = operator.request(op_root + "/quote", "POST")
        self.assertEqual(
            (offer["offerVersion"], offer["monthlyCents"], offer["setupCents"]),
            (1, 4900, 0),
        )
        self.assertEqual(operator.request(op_root + "/quote", "POST"), (200, offer))
        self.assertEqual(
            clinic.client.request(accept, "POST", {"offerVersion": 0})[1]["code"],
            "line_offer_changed",
        )
        self.assertEqual(
            clinic.client.request(accept, "POST", {"offerVersion": 1})[1]["state"],
            "accepted",
        )
        self.assertEqual(
            clinic.client.request(accept, "POST", {"offerVersion": 1})[1]["state"],
            "accepted",
        )
        self.assertEqual(
            operator.request(op_root + "/quote", "POST")[1]["code"],
            "line_state_conflict",
        )
        provision = op_root + "/provision"
        for body in (
            {"documentsApproved": False, "maximumMonthlyCents": 4900},
            {"documentsApproved": True, "maximumMonthlyCents": 4899},
        ):
            self.assertEqual(
                operator.request(provision, "POST", body)[1]["code"],
                "line_provisioning_not_authorized",
            )

        def simulate(_):
            client, _, _ = clinic.actor_client("operator")
            return client.request(
                provision,
                "POST",
                {"documentsApproved": True, "maximumMonthlyCents": 4900},
            )

        with ThreadPoolExecutor(max_workers=2) as workers:
            first, second = list(workers.map(simulate, (0, 1)))
        self.assertEqual(first, second)
        self.assertEqual(first[0], 200)
        self.assertEqual(
            (first[1]["state"], first[1]["providerReference"]),
            ("simulated", "simulated:" + identifier.replace("-", "")),
        )
        self.assertEqual(
            clinic.client.request(accept, "POST", {"offerVersion": 1})[1]["state"],
            "simulated",
        )
        self.assertEqual(operator.request(op_root, "DELETE")[0], 204)
        self.assertEqual(operator.request(op_root, "DELETE")[0], 204)
        self.assertEqual(clinic.client.request(self.path)[1][0]["state"], "released")
        self.assertEqual(
            clinic.client.request(self.path, "POST", {"areaCode": "11"})[0], 200
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.audit WHERE object_id='{identifier}' AND action='whatsapp.line.simulated';"
            ),
            "1",
        )

    def test_WAP_05_expiration_requires_a_new_version_and_acceptance(self):
        clinic = ClinicFixture()
        operator = clinic.actor_client("operator")[0]
        line = clinic.client.request(self.path, "POST", {"areaCode": "16"})[1]
        identifier = line["id"]
        accept = f"{self.path}/{identifier}/accept"
        op_root = (
            f"/operations/clinics/{clinic.clinic}/whatsapp/line-orders/{identifier}"
        )

        def expire():
            postgres(
                f"UPDATE odonto.phone_line_orders SET expires_at=now()-interval '1 minute' WHERE id='{identifier}';"
            )

        self.assertEqual(
            operator.request(op_root + "/quote", "POST")[1]["offerVersion"], 1
        )
        expire()
        self.assertEqual(
            clinic.client.request(accept, "POST", {"offerVersion": 1})[1]["code"],
            "line_offer_expired",
        )
        self.assertEqual(
            operator.request(op_root + "/quote", "POST")[1]["offerVersion"], 2
        )
        self.assertEqual(
            clinic.client.request(accept, "POST", {"offerVersion": 1})[1]["code"],
            "line_offer_changed",
        )
        self.assertEqual(
            clinic.client.request(accept, "POST", {"offerVersion": 2})[1]["state"],
            "accepted",
        )
        expire()
        body = {"documentsApproved": True, "maximumMonthlyCents": 4900}
        self.assertEqual(
            operator.request(op_root + "/provision", "POST", body)[1]["code"],
            "line_offer_expired",
        )
        self.assertEqual(
            operator.request(op_root + "/quote", "POST")[1]["offerVersion"], 3
        )
        self.assertEqual(
            operator.request(op_root + "/provision", "POST", body)[1]["code"],
            "line_state_conflict",
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.phone_line_orders WHERE id='{identifier}' AND provider_reference IS NULL;"
            ),
            "1",
        )
