"""Administrative domain quote snapshots and assisted settlement."""

from concurrent.futures import ThreadPoolExecutor
from unittest import TestCase
from uuid import uuid4

from contract_clinic import ClinicFixture
from http_support import Client
from stack_sql import postgres


def quote(host=None, **changes):
    return {
        "id": str(uuid4()),
        "hostname": host or f"cotacao-{uuid4().hex}.example.test",
        "operation": "registration",
        "registrar": "Registro sintético",
        "periodMonths": 12,
        "amountCents": 4200,
        **changes,
    }


def operations(clinic):
    return f"/operations/clinics/{clinic.clinic}/site/quotes"


ROOT = "/clinic/site/quotes"


class DomainQuoteContract(TestCase):
    def test_PUB_06_requires_version_consent_before_settlement_and_keeps_history(self):
        clinic, other = ClinicFixture(), ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        reception, _, _ = clinic.actor_client("reception")
        proposal = quote()
        endpoint = operations(clinic) + "/" + proposal["id"]
        accept = ROOT + "/" + proposal["id"] + "/accept"
        settlement = {"reference": "fixture-" + proposal["id"], "amountCents": 4200}
        self.assertEqual(clinic.client.request(ROOT), (200, []))
        self.assertEqual(reception.request(ROOT)[0], 403)
        self.assertEqual(
            clinic.client.request(operations(clinic), "POST", proposal)[0], 403
        )
        self.assertEqual(
            operator.request(endpoint + "/settlement", "POST", settlement)[0], 404
        )
        status, initial = operator.request(operations(clinic), "POST", proposal)
        self.assertEqual(
            (status, initial["version"], initial["currency"], initial["state"]),
            (200, 1, "BRL", "offered"),
        )
        self.assertEqual(
            operator.request(operations(clinic), "POST", proposal), (200, initial)
        )
        self.assertEqual(
            operator.request(
                operations(clinic), "POST", dict(proposal, amountCents=4300)
            )[1]["code"],
            "domain_quote_snapshot_mismatch",
        )
        self.assertEqual(
            operator.request(operations(other), "POST", proposal)[1]["code"],
            "domain_quote_snapshot_mismatch",
        )
        self.assertEqual(other.client.request(ROOT), (200, []))
        self.assertEqual(other.client.request(accept, "POST", {"version": 1})[0], 404)
        self.assertEqual(reception.request(accept, "POST", {"version": 1})[0], 403)
        self.assertEqual(
            clinic.client.request(accept, "POST", {"version": 2})[1]["code"],
            "domain_quote_unavailable",
        )
        self.assertEqual(
            operator.request(endpoint + "/settlement", "POST", settlement)[1]["code"],
            "domain_quote_unavailable",
        )

        status, accepted = clinic.client.request(accept, "POST", {"version": 1})
        self.assertEqual(
            (status, accepted["amountCents"], accepted["state"]),
            (200, 4200, "accepted"),
        )
        self.assertIsNotNone(accepted["acceptedAt"])
        self.assertEqual(
            clinic.client.request(accept, "POST", {"version": 1}), (200, accepted)
        )
        self.assertEqual(
            operator.request(operations(clinic), "POST", quote())[1]["code"],
            "domain_quote_in_progress",
        )
        self.assertEqual(
            operator.request(
                endpoint + "/settlement", "POST", dict(settlement, amountCents=4100)
            )[1]["code"],
            "domain_quote_amount_mismatch",
        )
        self.assertEqual(
            clinic.client.request(endpoint + "/settlement", "POST", settlement)[0], 403
        )
        status, settled = operator.request(endpoint + "/settlement", "POST", settlement)
        self.assertEqual((status, settled["state"]), (200, "settled"))
        self.assertIsNotNone(settled["settledAt"])
        self.assertNotIn("settlementReference", settled)
        self.assertEqual(
            operator.request(endpoint + "/settlement", "POST", settlement),
            (200, settled),
        )
        self.assertEqual(
            clinic.client.request(accept, "POST", {"version": 1}), (200, settled)
        )
        self.assertEqual(
            operator.request(
                endpoint + "/settlement", "POST", dict(settlement, reference="outra")
            )[1]["code"],
            "domain_quote_unavailable",
        )
        self.assertEqual(
            operator.request(endpoint, "DELETE")[1]["code"], "domain_quote_unavailable"
        )
        other_offer = quote()
        self.assertEqual(
            operator.request(operations(other), "POST", other_offer)[0], 200
        )
        self.assertEqual(
            other.client.request(
                ROOT + "/" + other_offer["id"] + "/accept", "POST", {"version": 1}
            )[0],
            200,
        )
        self.assertEqual(
            operator.request(
                operations(other) + "/" + other_offer["id"] + "/settlement",
                "POST",
                settlement,
            )[1]["code"],
            "domain_payment_reference_in_use",
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.audit WHERE clinic_id='{clinic.clinic}' AND action='site.domain_quote.settled';"
            ),
            "1",
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.checkout_attempts WHERE clinic_id='{clinic.clinic}';"
            ),
            "0",
        )

    def test_PUB_06_supersession_expiration_and_withdrawal_preserve_version_history(
        self,
    ):
        clinic = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        first = quote()
        self.assertEqual(operator.request(operations(clinic), "POST", first)[0], 200)
        second = quote(first["hostname"], amountCents=4900)
        status, replacement = operator.request(operations(clinic), "POST", second)
        self.assertEqual((status, replacement["version"]), (200, 2))
        self.assertEqual(
            clinic.client.request(
                ROOT + "/" + first["id"] + "/accept", "POST", {"version": 1}
            )[1]["code"],
            "domain_quote_unavailable",
        )
        postgres(f"""
            UPDATE odonto.domain_quotes SET offered_at=now()-interval '2 days',expires_at=now()-interval '1 day'
            WHERE id='{second["id"]}';
            """)
        self.assertEqual(
            clinic.client.request(
                ROOT + "/" + second["id"] + "/accept", "POST", {"version": 2}
            )[1]["code"],
            "domain_quote_unavailable",
        )
        _, history = clinic.client.request(ROOT)
        self.assertEqual(
            [(item["version"], item["state"]) for item in history],
            [(2, "expired"), (1, "superseded")],
        )
        third = quote(first["hostname"], amountCents=5100)
        status, replacement = operator.request(operations(clinic), "POST", third)
        self.assertEqual((status, replacement["version"]), (200, 3))
        self.assertEqual(
            clinic.client.request(
                ROOT + "/" + third["id"] + "/accept", "POST", {"version": 3}
            )[0],
            200,
        )
        endpoint = operations(clinic) + "/" + third["id"]
        status, withdrawn = operator.request(endpoint, "DELETE")
        self.assertEqual((status, withdrawn["state"]), (200, "withdrawn"))
        self.assertIsNotNone(withdrawn["acceptedAt"])
        self.assertEqual(operator.request(endpoint, "DELETE"), (200, withdrawn))
        self.assertEqual(
            operator.request(operations(clinic) + "/" + str(uuid4()), "DELETE")[0], 404
        )

    def test_PUB_06_registration_and_renewal_verify_the_binding_again(self):
        clinic, other = ClinicFixture(), ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        host = "vinculo-para-renovar.example.test"
        renewal = quote(host, operation="renewal")
        for changed in (
            dict(renewal, id="00000000-0000-0000-0000-000000000000"),
            dict(renewal, amountCents=0),
            dict(renewal, periodMonths=0),
            dict(renewal, periodMonths=121),
            dict(renewal, operation="unknown"),
        ):
            self.assertEqual(
                operator.request(operations(clinic), "POST", changed)[1]["code"],
                "invalid_domain_quote",
            )
        self.assertEqual(
            operator.request(operations(clinic), "POST", renewal)[1]["code"],
            "domain_quote_binding_conflict",
        )
        self.assertEqual(
            operator.request(
                f"/operations/clinics/{clinic.clinic}/site", "PUT", {"hostname": host}
            )[0],
            200,
        )
        self.assertEqual(
            operator.request(operations(other), "POST", renewal)[1]["code"],
            "domain_quote_binding_conflict",
        )
        self.assertEqual(
            operator.request(
                operations(clinic), "POST", dict(renewal, operation="registration")
            )[1]["code"],
            "domain_quote_binding_conflict",
        )
        self.assertEqual(operator.request(operations(clinic), "POST", renewal)[0], 200)
        accept = ROOT + "/" + renewal["id"] + "/accept"
        self.assertEqual(
            operator.request(
                f"/operations/clinics/{clinic.clinic}/site",
                "PUT",
                {"hostname": "outro-vinculo.example.test"},
            )[0],
            200,
        )
        self.assertEqual(
            clinic.client.request(accept, "POST", {"version": 1})[1]["code"],
            "domain_quote_binding_conflict",
        )
        self.assertEqual(
            operator.request(
                f"/operations/clinics/{clinic.clinic}/site", "PUT", {"hostname": host}
            )[0],
            200,
        )
        self.assertEqual(clinic.client.request(accept, "POST", {"version": 1})[0], 200)

    def test_PUB_06_concurrent_quote_retry_keeps_one_assisted_offer(self):
        clinic = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        proposal = quote()

        def request(_):
            client = Client()
            client.session_token = operator.session_token
            return client.request(operations(clinic), "POST", proposal)

        with ThreadPoolExecutor(max_workers=2) as workers:
            first, second = workers.map(request, range(2))
        self.assertEqual(first[0], 200)
        self.assertEqual(first, second)
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.domain_quotes WHERE clinic_id='{clinic.clinic}';"
            ),
            "1",
        )

    def test_PUB_06_demo_cannot_receive_a_charge_quote(self):
        fixture = ClinicFixture()
        operator, _, _ = fixture.actor_client("operator")
        target = "10000000-0000-4000-8000-000000000002"
        demonstration = f"/operations/clinics/{target}/demonstration"
        self.assertEqual(
            operator.request(
                demonstration,
                "PUT",
                {"plan": "solo", "reason": "Cotação sintética isolada"},
            )[0],
            200,
        )
        try:
            status, result = operator.request(
                f"/operations/clinics/{target}/site/quotes", "POST", quote()
            )
            self.assertEqual(
                (status, result["code"]), (409, "demonstration_billing_disabled")
            )
            self.assertEqual(
                postgres(
                    f"SELECT count(*) FROM odonto.domain_quotes WHERE clinic_id='{target}';"
                ),
                "0",
            )
        finally:
            postgres(f"""DELETE FROM odonto.demonstration_grants WHERE clinic_id='{target}';
                         UPDATE odonto.subscriptions SET is_demonstration=false WHERE clinic_id='{target}';""")
