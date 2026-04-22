from django.db import models

from apps.core.models import TenantScopedModel


class ProcedureType(TenantScopedModel):
    name = models.CharField(max_length=120)
    code = models.CharField(max_length=40)
    specialty = models.ForeignKey("professionals.Specialty", on_delete=models.SET_NULL, related_name="procedures", null=True, blank=True)
    duration_minutes = models.PositiveIntegerField(default=30)
    base_price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    buffer_before_minutes = models.PositiveIntegerField(default=0)
    buffer_after_minutes = models.PositiveIntegerField(default=0)
    pre_consultation_instructions = models.TextField(blank=True)
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        unique_together = [("tenant", "code")]

    def __str__(self) -> str:
        return self.name


class ProcedureEligibility(TenantScopedModel):
    procedure = models.ForeignKey("procedures.ProcedureType", on_delete=models.CASCADE, related_name="eligibilities")
    professional = models.ForeignKey("professionals.Professional", on_delete=models.CASCADE, related_name="eligible_procedures")

    class Meta:
        unique_together = [("procedure", "professional")]

    def __str__(self) -> str:
        return f"{self.professional} - {self.procedure}"
