"""Execute against an isolated Django server backed by PostgreSQL."""

import json
import os
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

BASE = os.environ.get("ODONTO_LEGACY_URL")
COLLECTIONS = (
    "units",
    "unit-hours",
    "specialties",
    "professionals",
    "professional-assignments",
    "professional-schedules",
    "schedule-blocks",
    "insurance-providers",
    "insurance-plans",
    "patients",
    "responsible-parties",
    "patient-notes",
    "procedures",
    "procedure-eligibilities",
    "price-tables",
    "procedure-prices",
    "appointments",
    "notifications",
)


def call(route, *, token=None, payload=None):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = None
    if payload is not None:
        data = json.dumps(payload).encode()
        headers["Content-Type"] = "application/json"
    request = Request(f"{BASE}/api/{route}", data=data, headers=headers)
    try:
        response = urlopen(request, timeout=8)
    except HTTPError as error:
        response = error
    with response:
        return response.status, json.loads(response.read())


@unittest.skipUnless(
    BASE, "Configure ODONTO_LEGACY_URL for the isolated Django server."
)
class LegacyHttpContract(unittest.TestCase):
    def login(self, email, password):
        status, body = call(
            "auth/login/", payload={"email": email, "password": password}
        )
        self.assertEqual(status, 200)
        self.assertTrue({"access", "refresh", "user"}.issubset(body))
        return body["access"]

    def test_authentication_and_reception_permissions(self):
        self.assertEqual(call("me/")[0], 401)
        access = self.login("recepcao@sorrisoprime.com", "Recepcao123!")
        self.assertEqual(call("users/", token=access)[0], 403)
        status, profile = call("me/", token=access)
        self.assertEqual(status, 200)
        self.assertTrue({"email", "role", "tenant", "permissions"}.issubset(profile))

    def test_operational_collections_keep_their_contract(self):
        access = self.login("admin@sorrisoprime.com", "Admin123!")
        for resource in COLLECTIONS:
            with self.subTest(resource=resource):
                status, body = call(f"{resource}/", token=access)
                self.assertEqual(status, 200)
                self.assertIsInstance(body, list)
                self.assertTrue(all("id" in item for item in body))
        status, dashboard = call("dashboard/summary/", token=access)
        self.assertEqual(status, 200)
        self.assertTrue({"tenant", "metrics", "today_appointments"}.issubset(dashboard))
        status, settings = call("tenant/settings/", token=access)
        self.assertEqual(status, 200)
        self.assertTrue(
            {"address_line_1", "appointment_slot_minutes"}.issubset(settings)
        )

    def test_duplicate_scope_and_cross_clinic_reads(self):
        first = self.login("admin@sorrisoprime.com", "Admin123!")
        second = self.login("contract@clinica-b.example.test", "Contract-local-2026!")
        _, first_patients = call("patients/", token=first)
        _, second_patients = call("patients/", token=second)
        first_ids = {item["id"] for item in first_patients}
        second_ids = {item["id"] for item in second_patients}
        self.assertTrue(first_ids and second_ids)
        self.assertTrue(first_ids.isdisjoint(second_ids))
        self.assertEqual(call(f"patients/{min(first_ids)}/", token=second)[0], 404)
        self.assertEqual(call(f"patients/{min(second_ids)}/", token=first)[0], 404)
