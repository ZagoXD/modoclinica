from datetime import time, timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.appointments.models import Appointment
from apps.clinics.models import ClinicUnit, ClinicUnitOperatingHour
from apps.core.services import create_appointment
from apps.patients.models import Patient
from apps.pricing.models import (
    InsurancePlan,
    InsuranceProvider,
    PriceTable,
    ProcedurePrice,
)
from apps.procedures.models import ProcedureEligibility, ProcedureType
from apps.professionals.models import (
    Professional,
    ProfessionalSchedule,
    ProfessionalUnitAssignment,
    Specialty,
)
from apps.tenants.models import Tenant, TenantSettings
from apps.users.models import Permission, Role, User


PERMISSIONS = [
    ("manage_tenant", "Gerenciar clinica", "tenant"),
    ("manage_users", "Gerenciar usuarios", "users"),
    ("manage_professionals", "Gerenciar profissionais", "professionals"),
    ("manage_patients", "Gerenciar pacientes", "patients"),
    ("manage_appointments", "Gerenciar agenda", "appointments"),
    ("manage_catalog", "Gerenciar catalogo", "catalog"),
]


class Command(BaseCommand):
    help = "Cria dados de demonstracao para teste manual."

    def handle(self, *args, **options):
        permission_map = {}
        for code, name, category in PERMISSIONS:
            permission, _ = Permission.objects.get_or_create(
                code=code, defaults={"name": name, "category": category}
            )
            permission_map[code] = permission

        roles_config = {
            "admin": [
                "manage_tenant",
                "manage_users",
                "manage_professionals",
                "manage_patients",
                "manage_appointments",
                "manage_catalog",
            ],
            "manager": [
                "manage_tenant",
                "manage_professionals",
                "manage_patients",
                "manage_appointments",
                "manage_catalog",
            ],
            "receptionist": [
                "manage_patients",
                "manage_appointments",
                "manage_catalog",
            ],
            "dentist": ["manage_patients", "manage_appointments"],
        }
        role_labels = {
            "admin": "Administrador",
            "manager": "Gerente",
            "receptionist": "Recepção",
            "dentist": "Dentista",
        }

        roles = {}
        for code, permissions in roles_config.items():
            role, _ = Role.objects.get_or_create(
                code=code, defaults={"name": role_labels[code]}
            )
            if role.name != role_labels[code]:
                role.name = role_labels[code]
                role.save(update_fields=["name"])
            role.permissions.set([permission_map[item] for item in permissions])
            roles[code] = role

        tenant, _ = Tenant.objects.get_or_create(
            slug="sorriso-prime",
            defaults={
                "name": "Clinica Sorriso Prime",
                "legal_name": "Clinica Sorriso Prime LTDA",
                "email": "contato@sorrisoprime.com",
                "phone": "11999990000",
                "whatsapp_number": "5511999990000",
            },
        )
        TenantSettings.objects.get_or_create(
            tenant=tenant,
            defaults={
                "public_description": "Clinica odontologica com foco em atendimento humanizado.",
                "booking_instructions": "Chegar com 15 minutos de antecedencia.",
                "cancellation_policy": "Cancelamentos com menos de 4h dependem de avaliacao da recepcao.",
                "address_line_1": "Av. Paulista, 1000",
                "city": "Sao Paulo",
                "state": "SP",
                "zipcode": "01310-100",
                "appointment_slot_minutes": 30,
            },
        )

        unit, _ = ClinicUnit.objects.get_or_create(
            tenant=tenant,
            code="MATRIZ",
            defaults={
                "name": "Unidade Paulista",
                "phone": "1133334444",
                "address_line_1": "Av. Paulista, 1000",
                "city": "Sao Paulo",
                "state": "SP",
                "zipcode": "01310-100",
            },
        )
        for weekday in range(5):
            ClinicUnitOperatingHour.objects.get_or_create(
                tenant=tenant,
                unit=unit,
                weekday=weekday,
                defaults={
                    "open_time": time(8, 0),
                    "close_time": time(18, 0),
                    "is_closed": False,
                },
            )

        admin_user, created = User.objects.get_or_create(
            email="admin@sorrisoprime.com",
            defaults={
                "username": "admin",
                "first_name": "Ana",
                "last_name": "Gestora",
                "tenant": tenant,
                "unit": unit,
                "role": roles["admin"],
                "is_staff": True,
            },
        )
        if created:
            admin_user.set_password("Admin123!")
            admin_user.save()

        receptionist_user, created = User.objects.get_or_create(
            email="recepcao@sorrisoprime.com",
            defaults={
                "username": "recepcao",
                "first_name": "Julia",
                "last_name": "Recepcao",
                "tenant": tenant,
                "unit": unit,
                "role": roles["receptionist"],
            },
        )
        if created:
            receptionist_user.set_password("Recepcao123!")
            receptionist_user.save()

        ortho, _ = Specialty.objects.get_or_create(tenant=tenant, name="Ortodontia")
        clinico, _ = Specialty.objects.get_or_create(
            tenant=tenant, name="Clinico geral"
        )

        professional_1, _ = Professional.objects.get_or_create(
            tenant=tenant,
            first_name="Carlos",
            last_name="Moraes",
            defaults={"email": "carlos@sorrisoprime.com", "license_number": "CRO12345"},
        )
        professional_1.specialties.set([ortho, clinico])
        professional_2, _ = Professional.objects.get_or_create(
            tenant=tenant,
            first_name="Marina",
            last_name="Souza",
            defaults={"email": "marina@sorrisoprime.com", "license_number": "CRO67890"},
        )
        professional_2.specialties.set([clinico])

        for professional, room in [
            (professional_1, "Sala 1"),
            (professional_2, "Sala 2"),
        ]:
            ProfessionalUnitAssignment.objects.get_or_create(
                tenant=tenant,
                professional=professional,
                unit=unit,
                defaults={"room_name": room},
            )
            for weekday in range(5):
                ProfessionalSchedule.objects.get_or_create(
                    tenant=tenant,
                    professional=professional,
                    unit=unit,
                    weekday=weekday,
                    defaults={
                        "start_time": time(8, 0),
                        "end_time": time(17, 0),
                        "slot_minutes": 30,
                    },
                )

        provider, _ = InsuranceProvider.objects.get_or_create(
            tenant=tenant, name="Odonto Plus"
        )
        plan, _ = InsurancePlan.objects.get_or_create(
            tenant=tenant, provider=provider, name="Executivo"
        )

        patient_1, _ = Patient.objects.get_or_create(
            tenant=tenant,
            cpf="12345678900",
            defaults={
                "full_name": "Fernanda Lima",
                "phone": "11988887777",
                "whatsapp": "11988887777",
                "email": "fernanda@email.com",
                "insurance_plan": plan,
            },
        )
        Patient.objects.get_or_create(
            tenant=tenant,
            cpf="55544433322",
            defaults={
                "full_name": "Rafael Gomes",
                "phone": "11977776666",
                "whatsapp": "11977776666",
                "email": "rafael@email.com",
            },
        )

        consulta, _ = ProcedureType.objects.get_or_create(
            tenant=tenant,
            code="CONS-INI",
            defaults={
                "name": "Consulta inicial",
                "specialty": clinico,
                "duration_minutes": 30,
                "base_price": 220,
                "pre_consultation_instructions": "Trazer exames anteriores se houver.",
            },
        )
        limpeza, _ = ProcedureType.objects.get_or_create(
            tenant=tenant,
            code="LIMP-01",
            defaults={
                "name": "Limpeza",
                "specialty": clinico,
                "duration_minutes": 45,
                "base_price": 180,
            },
        )
        for professional in [professional_1, professional_2]:
            for procedure in [consulta, limpeza]:
                ProcedureEligibility.objects.get_or_create(
                    tenant=tenant, professional=professional, procedure=procedure
                )

        base_table, _ = PriceTable.objects.get_or_create(
            tenant=tenant, name="Tabela base", defaults={"scope_type": "tenant"}
        )
        insurance_table, _ = PriceTable.objects.get_or_create(
            tenant=tenant,
            name="Tabela Odonto Plus Executivo",
            defaults={"scope_type": "insurance", "insurance_plan": plan},
        )
        ProcedurePrice.objects.get_or_create(
            tenant=tenant,
            price_table=base_table,
            procedure=consulta,
            defaults={"price": 220},
        )
        ProcedurePrice.objects.get_or_create(
            tenant=tenant,
            price_table=base_table,
            procedure=limpeza,
            defaults={"price": 180},
        )
        ProcedurePrice.objects.get_or_create(
            tenant=tenant,
            price_table=insurance_table,
            procedure=consulta,
            defaults={"price": 150},
        )

        if not Appointment.objects.filter(tenant=tenant).exists():
            next_business_day = timezone.localdate() + timedelta(days=1)
            while next_business_day.weekday() >= 5:
                next_business_day += timedelta(days=1)
            scheduled_start = timezone.make_aware(
                timezone.datetime.combine(next_business_day, time(9, 0)),
                timezone.get_current_timezone(),
            )
            create_appointment(
                tenant=tenant,
                actor=admin_user,
                unit=unit,
                professional=professional_1,
                patient=patient_1,
                procedure=consulta,
                scheduled_start=scheduled_start,
            )

        self.stdout.write(
            self.style.SUCCESS("Dados demo criados/atualizados com sucesso.")
        )
