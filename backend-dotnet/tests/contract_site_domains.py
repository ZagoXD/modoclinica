"""Domain proof, tenant isolation, replacement and expiration in PostgreSQL."""

from unittest import TestCase

from contract_clinic import ClinicFixture
from http_support import Client
from stack_sql import postgres


class SiteDomainContract(TestCase):
    def test_V2_60_domain_request_tracks_binding_and_removal_preserves_it(self):
        clinic = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        receptionist, _, _ = clinic.actor_client("reception")
        request = "/clinic/site/domain-request"
        binding = f"/operations/clinics/{clinic.clinic}/site"
        host = "domain-onboarding.example.test"
        self.assertEqual(receptionist.request(request)[0], 403)
        self.assertEqual(
            clinic.client.request(
                request,
                "PUT",
                {"hostname": "clinica.modoclinica.com", "mode": "connect"},
            )[0],
            400,
        )
        status, claim = clinic.client.request(
            request, "PUT", {"hostname": host, "mode": "connect"}
        )
        self.assertEqual(status, 200, claim)
        self.assertEqual(claim["state"], "awaiting_txt")
        self.assertEqual(claim["txtName"], "_modoclinica." + host)
        try:
            status, pending = operator.request(
                binding, "PUT", {"hostname": host, "verified": True}
            )
            self.assertEqual(
                (status, pending["code"]), (409, "domain_ownership_pending")
            )
            postgres(
                f"UPDATE odonto.domain_onboarding SET ownership_at=now() WHERE clinic_id='{clinic.clinic}';"
            )
            self.assertEqual(
                operator.request(binding, "PUT", {"hostname": host, "verified": True})[
                    0
                ],
                200,
            )
            self.assertEqual(clinic.client.request(request)[1]["state"], "linked")
            self.assertEqual(clinic.client.request(request, "DELETE")[0], 204)
            self.assertEqual(clinic.client.request("/clinic/site")[1]["hostname"], host)
        finally:
            postgres(
                f"DELETE FROM odonto.clinic_sites WHERE clinic_id='{clinic.clinic}';"
            )

    def test_PUB_01_indexing_is_explicit_and_revoked_for_demo(self):
        clinic = ClinicFixture("88667244-79b1-4c8d-8a74-12b8b8bcde61")
        operator, operator_id, _ = clinic.actor_client("operator")
        site = f"/operations/clinics/{clinic.clinic}/site"
        host = "clinica-seo.example.com"
        public = Client()
        resource = "/public/clinic-sites/" + host
        self.assertEqual(public.request(resource)[0], 404)
        self.assertNotIn("X-Modo-Site-Indexable", public.response_headers)
        self.assertEqual(
            operator.request(site, "PUT", {"hostname": host, "verified": True})[0],
            200,
        )
        self.assertEqual(
            clinic.client.request(
                "/clinic/site/draft",
                "PUT",
                {
                    "name": "Clínica SEO",
                    "intro": "Descrição pública",
                    "layout": "essencial",
                },
            )[0],
            200,
        )
        self.assertEqual(
            clinic.client.request("/clinic/site/publication", "POST")[0], 200
        )
        self.assertEqual(public.request(resource)[0], 200)
        self.assertEqual(public.response_headers["X-Modo-Site-Indexable"], "true")
        postgres(f"""
            UPDATE odonto.subscriptions SET is_demonstration=true
                WHERE clinic_id='{clinic.clinic}';
            INSERT INTO odonto.demonstration_grants
                (clinic_id, plan, starts_at, expires_at, reason, changed_by)
            VALUES ('{clinic.clinic}', 'clinic', now(), now()+interval '1 day', 'QA', '{operator_id}');
            """)
        self.assertEqual(public.request(resource)[0], 200)
        self.assertEqual(public.response_headers["X-Modo-Site-Indexable"], "false")
        self.assertEqual(operator.request(site, "DELETE")[0], 204)
        self.assertEqual(public.request(resource)[0], 404)
        self.assertNotIn("X-Modo-Site-Indexable", public.response_headers)

    def test_PUB_02_PUB_05_proof_is_current_tenant_bound_and_replaced_atomically(self):
        clinic = ClinicFixture("6d67d002-73da-4c9a-83b8-09d24e792ff5")
        other = ClinicFixture()
        operator, _, _ = clinic.actor_client("operator")
        host = "clinica-prova.example.test"
        replacement = "clinica-troca.example.test"
        public = "/public/clinic-sites/"
        route = f"/operations/clinics/{clinic.clinic}/site"
        other_route = f"/operations/clinics/{other.clinic}/site"
        editor = "/clinic/site"
        draft = {
            "name": "Localização pública",
            "intro": "Atendimento",
            "layout": "essencial",
        }

        self.assertEqual(
            operator.request(other_route, "PUT", {"hostname": host, "verified": True})[
                1
            ]["code"],
            "site_not_verified",
        )
        self.assertEqual(
            clinic.client.request(editor + "/publication", "POST")[1]["code"],
            "site_not_ready",
        )
        self.assertEqual(
            operator.request(route, "PUT", {"hostname": host, "verified": True})[0], 200
        )
        self.assertEqual(clinic.client.request(editor + "/draft", "PUT", draft)[0], 200)
        self.assertEqual(clinic.client.request(editor + "/publication", "POST")[0], 200)
        self.assertEqual(
            Client().request(public + host)[1]["content"]["name"], draft["name"]
        )
        self.assertEqual(Client().request(public + replacement)[0], 404)

        pending = operator.request(
            route, "PUT", {"hostname": replacement, "verified": False}
        )
        self.assertEqual(
            (pending[0], pending[1]["code"]), (409, "site_replacement_unverified")
        )
        self.assertEqual(Client().request(public + host)[0], 200)
        self.assertEqual(
            postgres(
                f"SELECT hostname FROM odonto.clinic_sites WHERE clinic_id='{clinic.clinic}';"
            ),
            host,
        )

        for verification_time in ("now()-interval '31 days'", "now()+interval '1 day'"):
            postgres(
                f"UPDATE odonto.clinic_sites SET verified_at={verification_time} WHERE clinic_id='{clinic.clinic}';"
            )
            self.assertEqual(Client().request(public + host)[0], 404)
            self.assertEqual(
                clinic.client.request(editor + "/rollback", "POST")[1]["code"],
                "site_not_ready",
            )
            _, admin = clinic.client.request(editor)
            self.assertEqual(
                (admin["verified"], admin.get("publishedAt")), (False, None)
            )

        self.assertEqual(
            operator.request(route, "PUT", {"hostname": host, "verified": True})[0], 200
        )
        self.assertEqual(Client().request(public + host)[0], 200)
        self.assertEqual(
            operator.request(route, "PUT", {"hostname": replacement, "verified": True})[
                0
            ],
            200,
        )
        self.assertEqual(Client().request(public + host)[0], 404)
        self.assertEqual(Client().request(public + replacement)[0], 404)
        self.assertEqual(
            clinic.client.request(editor + "/rollback", "POST")[1]["code"],
            "site_not_ready",
        )
        self.assertEqual(clinic.client.request(editor + "/publication", "POST")[0], 200)
        self.assertEqual(
            Client().request(public + replacement)[1]["content"]["name"], draft["name"]
        )

        self.assertEqual(
            operator.request(other_route, "PUT", {"hostname": host, "verified": False})[
                0
            ],
            200,
        )
        self.assertEqual(other.client.request(editor + "/draft", "PUT", draft)[0], 200)
        postgres(f"""
            UPDATE odonto.clinic_sites SET verified_at=now(), published=draft, published_at=now()
            WHERE clinic_id='{other.clinic}';
            """)
        self.assertEqual(Client().request(public + host)[0], 404)
        self.assertEqual(
            other.client.request(editor + "/publication", "POST")[1]["code"],
            "site_not_ready",
        )
        self.assertEqual(clinic.client.request(editor)[1]["hostname"], replacement)

        self.assertEqual(operator.request(route, "DELETE")[0], 204)
        self.assertEqual(operator.request(route, "DELETE")[0], 204)
        self.assertEqual(Client().request(public + replacement)[0], 404)
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.audit WHERE clinic_id='{clinic.clinic}' AND action='site.paused';"
            ),
            "1",
        )
