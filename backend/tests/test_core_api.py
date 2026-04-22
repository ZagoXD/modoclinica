import pytest
from rest_framework.test import APIClient

from apps.patients.models import Patient


@pytest.mark.django_db
def test_login_and_me_endpoint(user):
    client = APIClient()
    response = client.post(
        "/api/auth/login/",
        {"email": "admin@clinica-a.com", "password": "Admin123!"},
        format="json",
    )
    assert response.status_code == 200
    token = response.json()["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    me_response = client.get("/api/me/")
    assert me_response.status_code == 200
    assert me_response.json()["email"] == "admin@clinica-a.com"


@pytest.mark.django_db
def test_patient_dedup_is_scoped_by_tenant(user, tenant, another_tenant):
    client = APIClient()
    login_response = client.post(
        "/api/auth/login/",
        {"email": "admin@clinica-a.com", "password": "Admin123!"},
        format="json",
    )
    token = login_response.json()["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    Patient.objects.create(tenant=another_tenant, full_name="Outro", cpf="12345678900")

    allowed_response = client.post(
        "/api/patients/",
        {
            "full_name": "Paciente duplicado",
            "cpf": "12345678900",
            "phone": "11888888888",
            "whatsapp": "11888888888",
            "email": "dup@example.com",
        },
        format="json",
    )
    assert allowed_response.status_code == 201

    duplicate_response = client.post(
        "/api/patients/",
        {
            "full_name": "Paciente duplicado 2",
            "cpf": "12345678900",
            "phone": "11777777777",
            "whatsapp": "11777777777",
            "email": "dup2@example.com",
        },
        format="json",
    )
    assert duplicate_response.status_code == 400


@pytest.mark.django_db
def test_availability_and_appointment_conflict(user, unit, professional, procedure, patient, monday_date):
    client = APIClient()
    login_response = client.post(
        "/api/auth/login/",
        {"email": "admin@clinica-a.com", "password": "Admin123!"},
        format="json",
    )
    token = login_response.json()["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    availability_response = client.get(
        f"/api/availability/?professional={professional.id}&unit={unit.id}&procedure={procedure.id}&date={monday_date.isoformat()}",
    )
    assert availability_response.status_code == 200
    slots = availability_response.json()
    assert len(slots) > 0

    first_slot = slots[0]["start"]
    create_response = client.post(
        "/api/appointments/",
        {
            "unit": unit.id,
            "professional": professional.id,
            "patient": patient.id,
            "procedure": procedure.id,
            "scheduled_start": first_slot,
            "source": "manual",
        },
        format="json",
    )
    assert create_response.status_code == 201

    conflict_response = client.post(
        "/api/appointments/",
        {
            "unit": unit.id,
            "professional": professional.id,
            "patient": patient.id,
            "procedure": procedure.id,
            "scheduled_start": first_slot,
            "source": "manual",
        },
        format="json",
    )
    assert conflict_response.status_code == 400


@pytest.mark.django_db
def test_receptionist_can_load_operational_catalog_but_not_users(
    receptionist_user,
    unit,
    professional,
    procedure,
):
    client = APIClient()
    login_response = client.post(
        "/api/auth/login/",
        {"email": "recepcao@clinica-a.com", "password": "Recepcao123!"},
        format="json",
    )
    token = login_response.json()["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    units_response = client.get("/api/units/")
    professionals_response = client.get("/api/professionals/")
    procedures_response = client.get("/api/procedures/")
    settings_response = client.get("/api/tenant/settings/")
    users_response = client.get("/api/users/")

    assert units_response.status_code == 200
    assert professionals_response.status_code == 200
    assert procedures_response.status_code == 200
    assert settings_response.status_code == 200
    assert users_response.status_code == 403
