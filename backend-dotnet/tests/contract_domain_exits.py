"""Assisted domain exit preserves content and requires fresh proof to reassign."""

import json
from unittest import TestCase
from uuid import uuid4

from contract_clinic import ClinicFixture
from http_support import Client
from stack_sql import postgres


SITE = "/clinic/site"
EXIT = SITE + "/exits"
PUBLIC = "/public/clinic-sites/"
CONTENT = {
    "name": "Conteúdo da clínica anterior",
    "intro": "Texto público antes da saída.",
    "layout": "essencial",
}


def site(clinic):
    return "/operations/clinics/" + clinic.clinic + "/site"


class DomainExitContract(TestCase):
    def test_PUB_12_to_PUB_15_close_after_pausing_and_preserve_private_revisions(self):
        clinic, other = ClinicFixture(), ClinicFixture()
        receptionist, _, _ = clinic.actor_client("reception")
        operator, _, _ = clinic.actor_client("operator")
        host = "clinica-encerramento.example.test"
        self.assertEqual(clinic.client.request(EXIT), (200, []))
        self.assertEqual(operator.request(site(clinic) + "/exits"), (200, []))
        self.assertEqual(receptionist.request(EXIT)[0], 403)
        self.assertEqual(clinic.client.request(site(clinic) + "/exits")[0], 403)
        self.assertEqual(
            clinic.client.request(
                EXIT, "POST", {"id": str(uuid4()), "kind": "invalid"}
            )[1]["code"],
            "invalid_domain_exit",
        )
        self.assertEqual(
            clinic.client.request(
                EXIT, "POST", {"id": str(uuid4()), "kind": "closure"}
            )[1]["code"],
            "domain_exit_unavailable",
        )

        self.assertEqual(
            operator.request(site(clinic), "PUT", {"hostname": host, "verified": True})[
                0
            ],
            200,
        )
        self.assertEqual(clinic.client.request(SITE + "/draft", "PUT", CONTENT)[0], 200)
        self.assertEqual(clinic.client.request(SITE + "/publication", "POST")[0], 200)
        later = dict(CONTENT, name="Rascunho privado preservado")
        self.assertEqual(clinic.client.request(SITE + "/draft", "PUT", later)[0], 200)
        self.assertEqual(Client().request(PUBLIC + host)[0], 200)

        key = str(uuid4())
        request = {"id": key, "kind": "closure"}
        completion = {"registrarReference": "chamado-sintetico"}
        complete = site(clinic) + "/exits/" + key + "/complete"
        self.assertEqual(receptionist.request(EXIT, "POST", request)[0], 403)
        status, pending = clinic.client.request(EXIT, "POST", request)
        self.assertEqual(
            (status, pending["kind"], pending["hostname"]), (200, "closure", host)
        )
        self.assertIsNone(pending["completedAt"])
        self.assertEqual(Client().request(PUBLIC + host)[0], 404)
        self.assertEqual(clinic.client.request(EXIT, "POST", request), (200, pending))
        self.assertEqual(
            clinic.client.request(EXIT, "POST", dict(request, kind="transfer"))[1][
                "code"
            ],
            "domain_exit_conflict",
        )
        self.assertEqual(
            clinic.client.request(EXIT, "POST", dict(request, id=str(uuid4())))[1][
                "code"
            ],
            "domain_exit_pending",
        )
        self.assertEqual(
            operator.request(site(clinic), "PUT", {"hostname": host, "verified": True})[
                1
            ]["code"],
            "domain_exit_pending",
        )
        self.assertEqual(other.client.request(EXIT), (200, []))
        self.assertEqual(
            operator.request(
                site(other) + "/exits/" + key + "/complete", "POST", completion
            )[0],
            404,
        )
        self.assertEqual(clinic.client.request(complete, "POST", completion)[0], 403)
        self.assertEqual(operator.request(site(clinic) + "/exits"), (200, [pending]))
        postgres(
            f"UPDATE odonto.clinic_sites SET verified_at=NOW() WHERE clinic_id='{clinic.clinic}';"
        )
        self.assertEqual(
            operator.request(complete, "POST", completion)[1]["code"],
            "domain_exit_conflict",
        )
        postgres(
            f"UPDATE odonto.clinic_sites SET verified_at=NULL WHERE clinic_id='{clinic.clinic}';"
        )
        status, finished = operator.request(complete, "POST", completion)
        self.assertEqual(status, 200)
        self.assertIsNotNone(finished["completedAt"])
        self.assertNotIn("registrarReference", finished)
        self.assertEqual(
            operator.request(complete, "POST", completion), (200, finished)
        )
        self.assertEqual(
            operator.request(complete, "POST", {"registrarReference": "outro"})[1][
                "code"
            ],
            "domain_exit_conflict",
        )
        self.assertEqual(clinic.client.request(EXIT), (200, [finished]))
        self.assertEqual(Client().request(PUBLIC + host)[0], 404)
        detached = clinic.client.request(SITE)[1]
        self.assertIsNone(detached["hostname"])
        self.assertEqual(detached["draft"]["name"], later["name"])
        self.assertEqual(
            clinic.client.request(SITE + "/publication", "POST")[1]["code"],
            "site_not_ready",
        )
        self.assertEqual(
            postgres(
                f"SELECT published->>'name' FROM odonto.domain_exits WHERE id='{key}';"
            ),
            CONTENT["name"],
        )
        self.assertEqual(
            operator.request(site(clinic), "PUT", {"hostname": host, "verified": True})[
                1
            ]["code"],
            "site_not_verified",
        )

    def test_PUB_05_transfer_rejects_old_proof_and_never_shares_old_draft(self):
        old = ClinicFixture()
        recipient = ClinicFixture("8f1107ab-069d-40b7-a3ea-6f45e8870991")
        operator, _, _ = old.actor_client("operator")
        host = "clinica-transferencia.example.test"
        previous_revision = json.dumps(CONTENT)
        postgres(f"""
            INSERT INTO odonto.clinic_sites (clinic_id, hostname, verified_at, draft, published, published_at)
            VALUES ('{old.clinic}', '{host}', now(), '{previous_revision}'::jsonb, '{previous_revision}'::jsonb, now());
            UPDATE odonto.subscriptions SET overdue_since=current_date-9 WHERE clinic_id='{old.clinic}';
            """)
        key = str(uuid4())
        self.assertEqual(
            old.client.request(EXIT, "POST", {"id": key, "kind": "transfer"})[0], 200
        )
        self.assertEqual(
            operator.request(
                site(old) + "/exits/" + key + "/complete",
                "POST",
                {"registrarReference": "transferencia-sintetica"},
            )[0],
            200,
        )
        self.assertEqual(
            operator.request(
                site(recipient), "PUT", {"hostname": host, "verified": True}
            )[1]["code"],
            "site_not_verified",
        )
        self.assertEqual(
            operator.request(
                site(recipient), "PUT", {"hostname": host, "verified": False}
            )[0],
            200,
        )
        self.assertEqual(Client().request(PUBLIC + host)[0], 404)
        self.assertIsNone(recipient.client.request(SITE)[1]["draft"])
        # Move the fixture exit before the timestamp in the Compose proof to simulate a fresh endorsement.
        postgres(f"""
            UPDATE odonto.domain_exits SET requested_at='2025-12-29T00:00:00Z', completed_at='2025-12-30T00:00:00Z'
            WHERE id='{key}';
            """)
        self.assertEqual(
            operator.request(
                site(recipient), "PUT", {"hostname": host, "verified": True}
            )[0],
            200,
        )
        self.assertEqual(Client().request(PUBLIC + host)[0], 404)
        new = dict(CONTENT, name="Conteúdo da nova clínica")
        self.assertEqual(recipient.client.request(SITE + "/draft", "PUT", new)[0], 200)
        self.assertEqual(
            recipient.client.request(SITE + "/publication", "POST")[0], 200
        )
        self.assertEqual(
            Client().request(PUBLIC + host)[1]["content"]["name"], new["name"]
        )
        self.assertEqual(old.client.request(SITE)[1]["draft"]["name"], CONTENT["name"])
