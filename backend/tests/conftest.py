from datetime import time, timedelta

import pytest
from django.utils import timezone

from apps.clinics.models import ClinicUnit, ClinicUnitOperatingHour
from apps.patients.models import Patient
from apps.procedures.models import ProcedureEligibility, ProcedureType
from apps.professionals.models import Professional, ProfessionalSchedule, ProfessionalUnitAssignment
from apps.tenants.models import Tenant, TenantSettings
from apps.users.models import Permission, Role, User


@pytest.fixture
def permission_set(db):
    permissions = {}
    for code in [
        "manage_tenant",
        "manage_users",
        "manage_professionals",
        "manage_patients",
        "manage_appointments",
        "manage_catalog",
    ]:
        permissions[code] = Permission.objects.create(code=code, name=code, category="test")
    return permissions


@pytest.fixture
def admin_role(db, permission_set):
    role = Role.objects.create(code="admin-test", name="Admin Test")
    role.permissions.set(permission_set.values())
    return role


@pytest.fixture
def tenant(db):
    tenant = Tenant.objects.create(name="Clinica A", slug="clinica-a")
    TenantSettings.objects.create(tenant=tenant, appointment_slot_minutes=30)
    return tenant


@pytest.fixture
def another_tenant(db):
    tenant = Tenant.objects.create(name="Clinica B", slug="clinica-b")
    TenantSettings.objects.create(tenant=tenant, appointment_slot_minutes=30)
    return tenant


@pytest.fixture
def user(db, tenant, admin_role):
    return User.objects.create_user(
        email="admin@clinica-a.com",
        username="admin-a",
        password="Admin123!",
        tenant=tenant,
        role=admin_role,
    )


@pytest.fixture
def receptionist_role(db, permission_set):
    role = Role.objects.create(code="reception-test", name="Reception Test")
    role.permissions.set(
        [
            permission_set["manage_patients"],
            permission_set["manage_appointments"],
            permission_set["manage_catalog"],
        ]
    )
    return role


@pytest.fixture
def receptionist_user(db, tenant, receptionist_role):
    return User.objects.create_user(
        email="recepcao@clinica-a.com",
        username="recepcao-a",
        password="Recepcao123!",
        tenant=tenant,
        role=receptionist_role,
    )


@pytest.fixture
def unit(db, tenant):
    unit = ClinicUnit.objects.create(
        tenant=tenant,
        name="Matriz",
        code="MAT",
        address_line_1="Rua 1",
        city="Sao Paulo",
        state="SP",
    )
    ClinicUnitOperatingHour.objects.create(
        tenant=tenant,
        unit=unit,
        weekday=0,
        open_time=time(8, 0),
        close_time=time(18, 0),
    )
    return unit


@pytest.fixture
def specialty(db, tenant):
    from apps.professionals.models import Specialty

    return Specialty.objects.create(tenant=tenant, name="Clinico")


@pytest.fixture
def professional(db, tenant, unit, specialty):
    professional = Professional.objects.create(tenant=tenant, first_name="Carlos", last_name="Silva")
    professional.specialties.add(specialty)
    ProfessionalUnitAssignment.objects.create(tenant=tenant, professional=professional, unit=unit, room_name="Sala 1")
    ProfessionalSchedule.objects.create(
        tenant=tenant,
        professional=professional,
        unit=unit,
        weekday=0,
        start_time=time(8, 0),
        end_time=time(18, 0),
        slot_minutes=30,
    )
    return professional


@pytest.fixture
def procedure(db, tenant, specialty, professional):
    procedure = ProcedureType.objects.create(
        tenant=tenant,
        name="Consulta inicial",
        code="CONS-1",
        specialty=specialty,
        duration_minutes=30,
        base_price=100,
    )
    ProcedureEligibility.objects.create(tenant=tenant, procedure=procedure, professional=professional)
    return procedure


@pytest.fixture
def patient(db, tenant):
    return Patient.objects.create(
        tenant=tenant,
        full_name="Fernanda",
        cpf="12345678900",
        phone="11999999999",
    )


@pytest.fixture
def monday_date():
    day = timezone.localdate()
    while day.weekday() != 0:
        day = day + timedelta(days=1)
    return day
