from django.db import models
from django.db.models import Q

from apps.core.models import TenantScopedModel


class Patient(TenantScopedModel):
    full_name = models.CharField(max_length=150)
    cpf = models.CharField(max_length=20, blank=True, null=True)
    birth_date = models.DateField(null=True, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=20, blank=True, null=True)
    whatsapp = models.CharField(max_length=20, blank=True)
    gender = models.CharField(max_length=20, blank=True)
    notes = models.TextField(blank=True)
    insurance_plan = models.ForeignKey("pricing.InsurancePlan", on_delete=models.SET_NULL, related_name="patients", null=True, blank=True)

    class Meta:
        ordering = ["full_name"]
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "cpf"],
                condition=Q(cpf__isnull=False),
                name="unique_patient_cpf_per_tenant",
            ),
            models.UniqueConstraint(
                fields=["tenant", "phone"],
                condition=Q(phone__isnull=False),
                name="unique_patient_phone_per_tenant",
            ),
        ]

    def __str__(self) -> str:
        return self.full_name


class ResponsibleParty(TenantScopedModel):
    patient = models.ForeignKey("patients.Patient", on_delete=models.CASCADE, related_name="responsible_parties")
    full_name = models.CharField(max_length=150)
    relation = models.CharField(max_length=80, blank=True)
    cpf = models.CharField(max_length=20, blank=True)
    phone = models.CharField(max_length=20, blank=True)
    email = models.EmailField(blank=True)

    def __str__(self) -> str:
        return self.full_name


class PatientNote(TenantScopedModel):
    patient = models.ForeignKey("patients.Patient", on_delete=models.CASCADE, related_name="patient_notes")
    author = models.ForeignKey("users.User", on_delete=models.SET_NULL, related_name="patient_notes", null=True, blank=True)
    body = models.TextField()

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"Nota de {self.patient.full_name}"
