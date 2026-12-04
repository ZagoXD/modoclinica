"""Exercise the C# API against the isolated Compose stack."""

import json
import os
import unittest
from http.cookiejar import CookieJar
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request, build_opener

BASE = os.environ.get("ODONTO_API_URL", "http://localhost:8080/api/v1")


class Client:
    def __init__(self):
        self.opener = build_opener(HTTPCookieProcessor(CookieJar()))

    def request(self, path, method="GET", body=None, request_header=True):
        headers = {"Accept": "application/json"}
        if request_header:
            headers["X-Odonto-Request"] = "1"
        if body is not None:
            headers["Content-Type"] = "application/json"
            body = json.dumps(body).encode()
        try:
            response = self.opener.open(
                Request(BASE + path, data=body, headers=headers, method=method), timeout=8
            )
        except HTTPError as error:
            response = error
        with response:
            payload = response.read()
            return response.status, json.loads(payload) if payload else None

    def login(self, email, password="Demo-local-only-2026!"):
        return self.request("/auth/login", "POST", {"email": email, "password": password})


class SessionContract(unittest.TestCase):
    def test_two_clinics_get_distinct_scopes_and_rotated_sessions(self):
        clinic = Client()
        office = Client()
        self.assertEqual(clinic.request("/auth/me")[0], 401)
        self.assertEqual(clinic.login("recepcao@clinica.example.test")[0], 204)
        self.assertEqual(office.login("recepcao@consultorio.example.test")[0], 204)
        clinic_status, first = clinic.request("/auth/me")
        office_status, second = office.request("/auth/me")
        self.assertEqual((clinic_status, office_status), (200, 200))
        self.assertNotEqual(first["clinicId"], second["clinicId"])
        self.assertEqual(first["role"], "reception")
        self.assertEqual(clinic.request("/auth/refresh", "POST")[0], 204)
        self.assertEqual(clinic.request("/auth/logout", "POST")[0], 204)
        self.assertEqual(clinic.request("/auth/me")[0], 401)
        self.assertEqual(office.request("/auth/me")[0], 200)

    def test_login_does_not_disclose_account_and_requires_request_header(self):
        client = Client()
        self.assertEqual(client.login("missing@example.test", "bad")[0], 401)
        self.assertEqual(client.login("recepcao@clinica.example.test", "bad")[0], 401)
        self.assertEqual(
            client.request("/auth/logout", "POST", request_header=False)[0], 403
        )


if __name__ == "__main__":
    unittest.main()
