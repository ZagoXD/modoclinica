from django.db import models

from apps.core.models import TenantScopedModel


class InsuranceProvider(TenantScopedModel):
    name = models.CharField(max_length=100)
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        unique_together = [("tenant", "name")]

    def __str__(self) -> str:
        return self.name


class InsurancePlan(TenantScopedModel):
    provider = models.ForeignKey("pricing.InsuranceProvider", on_delete=models.CASCADE, related_name="plans")
    name = models.CharField(max_length=100)
    code = models.CharField(max_length=40, blank=True)
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        unique_together = [("tenant", "provider", "name")]

    def __str__(self) -> str:
        return f"{self.provider.name} - {self.name}"


class PriceTable(TenantScopedModel):
    SCOPE_TYPES = [
        ("tenant", "Clinica"),
        ("unit", "Unidade"),
        ("professional", "Profissional"),
        ("insurance", "Convenio"),
    ]

    name = models.CharField(max_length=120)
    scope_type = models.CharField(max_length=30, choices=SCOPE_TYPES, default="tenant")
    unit = models.ForeignKey("clinics.ClinicUnit", on_delete=models.CASCADE, related_name="price_tables", null=True, blank=True)
    professional = models.ForeignKey(
        "professionals.Professional",
        on_delete=models.CASCADE,
        related_name="price_tables",
        null=True,
        blank=True,
    )
    insurance_plan = models.ForeignKey("pricing.InsurancePlan", on_delete=models.CASCADE, related_name="price_tables", null=True, blank=True)
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class ProcedurePrice(TenantScopedModel):
    price_table = models.ForeignKey("pricing.PriceTable", on_delete=models.CASCADE, related_name="procedure_prices")
    procedure = models.ForeignKey("procedures.ProcedureType", on_delete=models.CASCADE, related_name="prices")
    price = models.DecimalField(max_digits=10, decimal_places=2)
    duration_minutes = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        unique_together = [("price_table", "procedure")]

    def __str__(self) -> str:
        return f"{self.price_table} - {self.procedure}"
