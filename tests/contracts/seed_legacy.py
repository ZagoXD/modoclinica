"""Run via manage.py shell in the isolated legacy contract database."""

from apps.patients.models import Patient
from apps.tenants.models import Tenant, TenantSettings
from apps.users.models import Role, User

tenant, _ = Tenant.objects.get_or_create(
    slug="contrato-clinica-b", defaults={"name": "Clínica B (Contrato)"}
)
TenantSettings.objects.get_or_create(tenant=tenant)
if not User.objects.filter(email="contract@clinica-b.example.test").exists():
    User.objects.create_user(
        username="contract-clinic-b",
        email="contract@clinica-b.example.test",
        password="Contract-local-2026!",
        tenant=tenant,
        role=Role.objects.get(code="admin"),
    )
Patient.objects.get_or_create(tenant=tenant, full_name="Paciente B (Contrato)")
