from django.db import models

from apps.core.models import TenantScopedModel


class ClinicUnit(TenantScopedModel):
    name = models.CharField(max_length=120)
    code = models.CharField(max_length=30)
    phone = models.CharField(max_length=20, blank=True)
    address_line_1 = models.CharField(max_length=200)
    address_line_2 = models.CharField(max_length=200, blank=True)
    city = models.CharField(max_length=80)
    state = models.CharField(max_length=80)
    zipcode = models.CharField(max_length=20, blank=True)
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        unique_together = [("tenant", "code")]

    def __str__(self) -> str:
        return self.name


class ClinicUnitOperatingHour(TenantScopedModel):
    unit = models.ForeignKey("clinics.ClinicUnit", on_delete=models.CASCADE, related_name="operating_hours")
    weekday = models.PositiveSmallIntegerField()
    open_time = models.TimeField()
    close_time = models.TimeField()
    is_closed = models.BooleanField(default=False)

    class Meta:
        ordering = ["weekday", "open_time"]
        unique_together = [("unit", "weekday")]

    def __str__(self) -> str:
        return f"{self.unit.name} - {self.weekday}"
