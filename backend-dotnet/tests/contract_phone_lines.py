"""Dedicated line pricing and state transitions, without calling Twilio."""

from concurrent.futures import ThreadPoolExecutor
from unittest import TestCase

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

    def order_fixture(self):
        clinic = ClinicFixture()
        operator = clinic.actor_client("operator")[0]
        line = clinic.client.request(self.path, "POST", {"areaCode": "16"})[1]
        line_id = line["id"]
        accept = f"{self.path}/{line_id}/accept"
        ops = f"/operations/clinics/{clinic.clinic}/whatsapp/line-orders/{line_id}"

        def simulate(**updates):
            body = {"documentsApproved": True, "maximumMonthlyCents": 4900, **updates}
            return operator.request(ops + "/provision", "POST", body)

        def confirm(version):
            return clinic.client.request(accept, "POST", {"offerVersion": version})

        def purchases():
            return postgres(
                f"SELECT count(*) FROM odonto.phone_line_simulator_purchases WHERE order_id='{line_id}';"
            )

        return clinic, operator, line_id, ops, simulate, confirm, purchases

    def test_WAP_04_stock_price_and_definite_refusal_do_not_buy(self):
        clinic, operator, line_id, ops, simulate, confirm, purchases = (
            self.order_fixture()
        )
        self.assertEqual(
            operator.request(ops + "/reconcile", "POST")[1]["code"],
            "line_state_conflict",
        )
        self.assertEqual(operator.request(ops + "/quote", "POST")[1]["offerVersion"], 1)
        self.assertEqual(confirm(1)[1]["state"], "accepted")
        self.assertEqual(simulate(simulation="unknown")[1]["code"], "line_simulation")
        for inventory in (-1, 1000001):
            self.assertEqual(
                simulate(inventoryMonthlyCents=inventory)[1]["code"], "line_simulation"
            )
        self.assertEqual(
            simulate(simulation="out_of_stock")[1]["state"], "stock_unavailable"
        )
        self.assertEqual(simulate()[1]["code"], "line_state_conflict")
        self.assertEqual(purchases(), "0")
        self.assertEqual(operator.request(ops + "/quote", "POST")[1]["offerVersion"], 2)
        self.assertEqual(confirm(2)[1]["state"], "accepted")
        status, revised = simulate(inventoryMonthlyCents=6200)
        self.assertEqual(
            (
                status,
                revised["offerVersion"],
                revised["state"],
                revised["monthlyCents"],
            ),
            (200, 3, "offered", 6200),
        )
        self.assertEqual(confirm(2)[1]["code"], "line_offer_changed")
        self.assertEqual(confirm(3)[1]["state"], "accepted")
        self.assertEqual(simulate()[1]["code"], "line_provisioning_not_authorized")
        self.assertEqual(
            simulate(
                maximumMonthlyCents=6200,
                inventoryMonthlyCents=6200,
                simulation="declined",
            )[1]["state"],
            "purchase_declined",
        )
        self.assertEqual(confirm(3)[1]["state"], "purchase_declined")
        self.assertEqual(
            operator.request(ops + "/quote", "POST")[1]["code"], "line_state_conflict"
        )
        self.assertEqual(purchases(), "0")
        postgres(
            f"UPDATE odonto.phone_line_orders SET expires_at=now()-interval '1 minute' WHERE id='{line_id}';"
        )
        self.assertEqual(
            simulate(maximumMonthlyCents=6200)[1]["code"], "line_offer_expired"
        )
        self.assertEqual(operator.request(ops + "/quote", "POST")[1]["offerVersion"], 4)
        self.assertEqual(confirm(3)[1]["code"], "line_offer_changed")
        self.assertEqual(confirm(4)[1]["state"], "accepted")
        self.assertEqual(simulate()[1]["state"], "simulated")
        self.assertEqual(purchases(), "1")
        self.assertEqual(clinic.client.request(self.path)[1][0]["id"], line_id)

    def test_WAP_05_timeout_checks_fixture_before_retry_or_release(self):
        for simulation, expected in (
            ("timeout_before_purchase", "accepted"),
            ("timeout_after_purchase", "simulated"),
        ):
            with self.subTest(simulation=simulation):
                clinic, operator, line_id, ops, simulate, confirm, purchases = (
                    self.order_fixture()
                )
                outside = ClinicFixture()
                wrong_tenant = ops.replace(clinic.clinic, outside.clinic)
                reconcile = ops + "/reconcile"
                self.assertEqual(operator.request(ops + "/quote", "POST")[0], 200)
                self.assertEqual(confirm(1)[1]["state"], "accepted")
                self.assertEqual(
                    operator.request(reconcile, "POST")[1]["state"], "accepted"
                )
                status, pending = simulate(simulation=simulation)
                self.assertEqual(
                    (status, pending["state"], pending["providerReference"]),
                    (200, "purchase_review", None),
                )
                self.assertEqual(simulate()[1]["code"], "line_state_conflict")
                self.assertEqual(
                    operator.request(ops, "DELETE")[1]["code"], "line_state_conflict"
                )
                self.assertEqual(clinic.client.request(reconcile, "POST")[0], 403)
                self.assertEqual(
                    operator.request(wrong_tenant + "/reconcile", "POST")[0], 404
                )
                self.assertEqual(purchases(), "0" if expected == "accepted" else "1")
                clients = [clinic.actor_client("operator")[0] for _ in range(2)]
                with ThreadPoolExecutor(max_workers=2) as workers:
                    first, second = workers.map(
                        lambda client: client.request(reconcile, "POST"), clients
                    )
                self.assertEqual(first, second)
                self.assertEqual((first[0], first[1]["state"]), (200, expected))
                self.assertEqual(simulate()[1]["state"], "simulated")
                self.assertEqual(purchases(), "1")
                self.assertEqual(
                    postgres(
                        f"SELECT count(*) FROM odonto.audit WHERE object_id='{line_id}' AND action='whatsapp.line.simulated';"
                    ),
                    "1",
                )

    def test_WAP_05_registration_denied_keeps_line_inactive_and_release_recovers(self):
        for simulation, expected_release in (
            ("registration_denied", "t"),
            ("release_timeout_before", "f"),
            ("release_timeout_after", "t"),
        ):
            with self.subTest(simulation=simulation):
                clinic, operator, line_id, ops, simulate, confirm, purchases = (
                    self.order_fixture()
                )
                self.assertEqual(operator.request(ops + "/quote", "POST")[0], 200)
                self.assertEqual(confirm(1)[1]["state"], "accepted")
                status, denied = simulate(simulation=simulation)
                self.assertEqual(
                    (status, denied["state"], denied["monthlyCents"]),
                    (200, "registration_denied", 4900),
                )
                self.assertTrue(denied["providerReference"].startswith("simulated:"))
                self.assertEqual(simulate(), (200, denied))
                self.assertEqual(
                    operator.request(ops + "/reconcile", "POST"), (200, denied)
                )
                self.assertEqual(purchases(), "1")
                self.assertEqual(
                    postgres(
                        f"SELECT count(*) FROM odonto.whatsapp_channels WHERE clinic_id='{clinic.clinic}';"
                    ),
                    "0",
                )
                release = f"SELECT released FROM odonto.phone_line_simulator_purchases WHERE order_id='{line_id}';"
                self.assertEqual(
                    operator.request(ops, "DELETE")[0],
                    204 if simulation == "registration_denied" else 202,
                )
                self.assertEqual(postgres(release), expected_release)
                if simulation != "registration_denied":
                    self.assertEqual(
                        clinic.client.request(self.path)[1][0]["state"],
                        "release_pending",
                    )
                    self.assertEqual(
                        clinic.client.request(self.path, "POST", {"areaCode": "16"})[1][
                            "code"
                        ],
                        "line_order_exists",
                    )
                self.assertEqual(operator.request(ops, "DELETE")[0], 204)
                self.assertEqual(operator.request(ops, "DELETE")[0], 204)
                self.assertEqual(postgres(release), "t")
                self.assertEqual(
                    clinic.client.request(self.path)[1][0]["state"], "released"
                )
