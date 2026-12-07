"""Permission matrix and isolation checks against the real HTTP stack."""

import re
import unittest
from urllib.parse import urlencode

from http_support import Client, documented_operations


PLACEHOLDER_ID = "30000000-0000-4000-8000-000000000001"
PERIOD = {"from": "2026-01-10T00:00:00Z", "until": "2026-01-11T00:00:00Z"}
PUBLIC_OPERATIONS = {
    ("GET", "/version"),
    ("GET", "/plans"),
    ("GET", "/clinic/billing/offers"),
    ("GET", "/public/clinic-sites/{hostname}"),
    ("POST", "/interests"),
    ("POST", "/auth/login"),
    ("POST", "/auth/logout"),  # Idempotent cleanup with or without a session.
    ("POST", "/auth/recover"),
    ("POST", "/auth/reset"),
    ("POST", "/auth/accept-invite"),
    ("POST", "/auth/mfa/verify"),
}


def contract_probe(method, template):
    values = {"id": PLACEHOLDER_ID, "weekday": "1", "jobId": "1", "day": "2026-01-10"}
    path = re.sub(r"\{(\w+)\}", lambda m: values.get(m[1], PLACEHOLDER_ID), template)
    if template == "/notifications/{id}/read":
        path = "/notifications/1/read"
    if method == "GET" and path in ("/appointments", "/schedule-blocks"):
        query = (
            PERIOD
            if path == "/appointments"
            else {**PERIOD, "dentistId": PLACEHOLDER_ID}
        )
        path += "?" + urlencode(query)
    body = None if method in {"GET", "DELETE"} else {}
    if method in {"POST", "PUT"}:
        if template == "/clinic/settings":
            body = {
                "name": "Clínica sintética",
                "timeZone": "America/Sao_Paulo",
                "slotMinutes": 30,
            }
        elif template in {"/units", "/units/{id}"}:
            body = {
                "name": "Unidade sintética",
                "code": "U-TEST",
                "uf": "SP",
                "address": "Rua de Teste",
                "city": "São Paulo",
            }
        elif template in {"/specialties", "/specialties/{id}"}:
            body = {"name": "Especialidade sintética"}
        elif template in {"/dentists", "/dentists/{id}"}:
            body = {"name": "Dentista sintético"}
        elif template.endswith("/hours/{weekday}") and template.startswith(
            "/dentists/"
        ):
            body = {"opens": 480, "closes": 720, "step": 30}
        elif template in {
            "/insurers",
            "/insurers/{id}",
            "/insurance-plans",
            "/insurance-plans/{id}",
        }:
            body = {"name": "Convênio sintético"}
        elif template in {"/procedures", "/procedures/{id}"}:
            body = {
                "name": "Procedimento sintético",
                "code": "P-TEST",
                "duration": 30,
                "basePrice": 100,
            }
        elif template in {"/price-tables", "/price-tables/{id}"}:
            body = {"name": "Tabela sintética", "scope": "clinic"}
        elif template == "/price-tables/{id}/lines/{procedureId}":
            body = {"amount": 100, "duration": 30}
        elif template in {"/appointments", "/appointments/{id}"}:
            body = {"context": {}, "source": "manual"}
        elif template == "/appointments/{id}/status":
            body = {"action": "confirm"}
        elif template == "/patients" or template == "/patients/{id}":
            body = {"name": "Paciente sintético"}
        elif "/responsibles" in template:
            body = {
                "name": "Responsável sintético",
                "relation": "Pai",
                "phone": "11999999999",
            }
        elif template.endswith("/notes"):
            body = {"body": "Nota sintética"}
        elif template == "/schedule-blocks":
            body = {
                "reason": "Teste de contrato",
                "start": "2099-01-10T12:00:00Z",
                "end": "2099-01-10T12:30:00Z",
            }
        elif template == "/privacy/requests":
            body = {"kind": "access", "patientIds": [PLACEHOLDER_ID]}
        elif template.endswith("/verify"):
            body = {"identityVerified": True}
        elif template.endswith("/resolve"):
            body = {"resolution": "Resolução sintética"}
        elif template == "/clinic/support-grants":
            body = {
                "operatorEmail": "operacao@odonto.example.test",
                "ticket": "T-01",
                "purpose": "Teste",
                "minutes": 60,
            }
    return path, body


class AccessBoundaryContract(unittest.TestCase):
    """QT-04 matrix across actual HTTP routes and the PostgreSQL session store."""


class RoleBoundaryContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.actors = {
            "reception": Client(),
            "dentist": Client(),
            "other_clinic": Client(),
        }
        for role, email in {
            "reception": "recepcao@clinica.example.test",
            "dentist": "dentista1@clinica.example.test",
            "other_clinic": "recepcao@consultorio.example.test",
        }.items():
            status, problem = cls.actors[role].login(email)
            if status != 204:
                raise AssertionError((role, status, problem))

    def test_PA_05_other_clinic_cannot_modify_existing_patient(self):
        owner, outsider = (self.actors[role] for role in ("reception", "other_clinic"))
        status, patients = owner.request("/patients")
        self.assertEqual(status, 200)
        patient = patients[0]
        path = f"/patients/{patient['id']}"
        before = owner.request(path)
        self.assertEqual(before[0], 200)
        status, problem = outsider.request(
            path,
            "PUT",
            {"name": "Tentativa rejeitada", "dentistId": patient["dentistId"]},
        )
        self.assertEqual((status, problem["code"]), (404, "not_found"))
        self.assertEqual(owner.request(path), before)

    def test_AT_01_other_clinic_cannot_list_existing_appointment_history(self):
        owner, outsider = (self.actors[role] for role in ("reception", "other_clinic"))
        status, appointments = owner.request("/appointments?" + urlencode(PERIOD))
        self.assertEqual(status, 200)
        path = f"/appointments/{appointments[0]['id']}/history"
        self.assertEqual(owner.request(path)[0], 200)
        self.assertEqual(outsider.request(path)[0], 404)

    def test_EQ_06_other_clinic_cannot_read_existing_unit_calendar(self):
        owner, outsider = (self.actors[role] for role in ("reception", "other_clinic"))
        status, units = owner.request("/units")
        self.assertEqual(status, 200)
        path = f"/units/{units[0]['id']}/hours"
        self.assertEqual(owner.request(path)[0], 200)
        self.assertEqual(outsider.request(path)[0], 404)

    def test_PA_01_other_clinic_cannot_filter_by_existing_dentist(self):
        owner, outsider = (self.actors[role] for role in ("reception", "other_clinic"))
        dentist = owner.request("/dentists")[1][0]["id"]
        path = f"/patients?dentistId={dentist}"
        self.assertEqual(owner.request(path)[0], 200)
        self.assertEqual(outsider.request(path)[0], 404)

    def test_PA_03_other_clinic_cannot_search_by_existing_dentist(self):
        owner, outsider = (self.actors[role] for role in ("reception", "other_clinic"))
        dentist = owner.request("/dentists")[1][0]["id"]
        body = {"dentistId": dentist, "search": "Demonstração"}
        self.assertEqual(owner.request("/patients/search", "POST", body)[0], 200)
        self.assertEqual(outsider.request("/patients/search", "POST", body)[0], 404)

    def test_AG_05_other_clinic_cannot_filter_appointments_by_existing_dentist(self):
        owner, outsider = (self.actors[role] for role in ("reception", "other_clinic"))
        dentist = owner.request("/dentists")[1][0]["id"]
        path = "/appointments?" + urlencode({**PERIOD, "dentistId": dentist})
        self.assertEqual(owner.request(path)[0], 200)
        self.assertEqual(outsider.request(path)[0], 404)

    def test_AG_05_other_clinic_cannot_filter_appointments_by_existing_unit(self):
        owner, outsider = (self.actors[role] for role in ("reception", "other_clinic"))
        unit = owner.request("/units")[1][0]["id"]
        path = "/appointments?" + urlencode({**PERIOD, "unitId": unit})
        self.assertEqual(owner.request(path)[0], 200)
        self.assertEqual(outsider.request(path)[0], 404)


ADMIN_ROUTES = {
    "V2-71",
    "V2-72",
    "V2-73",
    "V2-74",
    "V2-75",
    "V2-76",
    "V2-22",
    "V2-23",
    "V2-24",
    "V2-16",
    "V2-17",
    "V2-18",
    "V2-28",
    "V2-29",
    "V2-30",
    "V2-39",
    "ID-02",
    "ID-03",
    "ID-04",
    "ID-05",
    "ID-06",
    "EQ-02",
    "EQ-04",
    "EQ-05",
    "EQ-07",
    "EQ-08",
    "EQ-09",
    "EQ-11",
    "EQ-12",
    "EQ-14",
    "EQ-16",
    "EQ-17",
    "EQ-18",
    "EQ-19",
    "EQ-20",
    "EQ-21",
    "EQ-22",
    "PC-02",
    "PC-04",
    "PC-06",
    "PC-07",
    "PC-08",
    "PC-09",
    "PC-11",
    "PC-13",
    "PC-14",
    "GV-01",
    "GV-02",
    "GV-03",
    "GV-04",
    "GV-05",
    "GV-06",
    "GV-07",
    "GV-08",
    "GV-09",
    "GV-10",
}
OPERATOR_ROUTES = {
    "V2-25",
    "V2-26",
    "V2-27",
    "CM-03",
    "CM-05",
    "CM-06",
    "CM-07",
    "GV-11",
    "V2-31",
    "V2-32",
    "V2-33",
    "V2-35",
    "V2-36",
    "V2-37",
    "V2-38",
    "V2-40",
}


def role_case(method, template, role):
    def exercise(self):
        path, body = contract_probe(method, template)
        status, problem = self.actors[role].request(path, method, body)
        self.assertEqual(status, 403, (role, method, path, problem))
        self.assertEqual(problem["code"], "forbidden")

    return exercise


def boundary_case(method, template, status, request_header):
    def exercise(self):
        client = Client()
        path, body = contract_probe(method, template)
        if method == "POST" and template.endswith("/regulatory"):
            received, problem = client.request(
                path,
                method,
                b"--modo-probe--\r\n",
                request_header,
                content_type="multipart/form-data; boundary=modo-probe",
            )
        else:
            received, problem = client.request(path, method, body, request_header)
        self.assertEqual(received, status, (method, path, problem))
        self.assertEqual(problem["status"], status)
        self.assertEqual(client.response_headers["Cache-Control"], "no-store")

    return exercise


for case, verb, route in documented_operations():
    name = "test_" + case.replace("-", "_")
    if (verb, route) not in PUBLIC_OPERATIONS:
        setattr(
            AccessBoundaryContract,
            name + "_requires_session",
            boundary_case(verb, route, 401, True),
        )
    if verb != "GET":
        setattr(
            AccessBoundaryContract,
            name + "_requires_write_header",
            boundary_case(verb, route, 403, False),
        )
    if case in ADMIN_ROUTES | OPERATOR_ROUTES:
        for actor_role in ("dentist", "reception"):
            setattr(
                RoleBoundaryContract,
                f"{name}_rejects_{actor_role}",
                role_case(verb, route, actor_role),
            )
