from django.db import models

from apps.core.models import TenantScopedModel


class Specialty(TenantScopedModel):
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)

    class Meta:
        ordering = ["name"]
        unique_together = [("tenant", "name")]

    def __str__(self) -> str:
        return self.name


class Professional(TenantScopedModel):
    first_name = models.CharField(max_length=80)
    last_name = models.CharField(max_length=80, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=20, blank=True)
    license_number = models.CharField(max_length=50, blank=True)
    notes = models.TextField(blank=True)
    default_buffer_before = models.PositiveIntegerField(default=0)
    default_buffer_after = models.PositiveIntegerField(default=0)
    active = models.BooleanField(default=True)
    specialties = models.ManyToManyField("professionals.Specialty", related_name="professionals", blank=True)

    class Meta:
        ordering = ["first_name", "last_name"]

    def __str__(self) -> str:
        return f"{self.first_name} {self.last_name}".strip()


class ProfessionalUnitAssignment(TenantScopedModel):
    professional = models.ForeignKey("professionals.Professional", on_delete=models.CASCADE, related_name="unit_assignments")
    unit = models.ForeignKey("clinics.ClinicUnit", on_delete=models.CASCADE, related_name="professional_assignments")
    room_name = models.CharField(max_length=80, blank=True)

    class Meta:
        unique_together = [("professional", "unit")]

    def __str__(self) -> str:
        return f"{self.professional} - {self.unit}"


class ProfessionalSchedule(TenantScopedModel):
    professional = models.ForeignKey("professionals.Professional", on_delete=models.CASCADE, related_name="schedules")
    unit = models.ForeignKey("clinics.ClinicUnit", on_delete=models.CASCADE, related_name="professional_schedules")
    weekday = models.PositiveSmallIntegerField()
    start_time = models.TimeField()
    end_time = models.TimeField()
    slot_minutes = models.PositiveIntegerField(default=30)
    is_available = models.BooleanField(default=True)

    class Meta:
        ordering = ["weekday", "start_time"]

    def __str__(self) -> str:
        return f"{self.professional} - {self.weekday}"


class ScheduleBlock(TenantScopedModel):
    BLOCK_TYPES = [
        ("break", "Intervalo"),
        ("vacation", "Ferias"),
        ("meeting", "Reuniao"),
        ("personal", "Pessoal"),
    ]

    professional = models.ForeignKey("professionals.Professional", on_delete=models.CASCADE, related_name="blocks")
    unit = models.ForeignKey("clinics.ClinicUnit", on_delete=models.CASCADE, related_name="schedule_blocks", null=True, blank=True)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    block_type = models.CharField(max_length=30, choices=BLOCK_TYPES, default="break")
    reason = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["starts_at"]

    def __str__(self) -> str:
        return f"{self.professional} - {self.starts_at}"
