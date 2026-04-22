from django.db import models

from apps.core.models import TenantScopedModel, TimeStampedModel


class Appointment(TenantScopedModel):
    STATUS_SCHEDULED = "scheduled"
    STATUS_CONFIRMED = "confirmed"
    STATUS_CANCELED = "canceled"
    STATUS_COMPLETED = "completed"
    STATUS_NO_SHOW = "no_show"

    STATUS_CHOICES = [
        (STATUS_SCHEDULED, "Agendada"),
        (STATUS_CONFIRMED, "Confirmada"),
        (STATUS_CANCELED, "Cancelada"),
        (STATUS_COMPLETED, "Concluida"),
        (STATUS_NO_SHOW, "Faltou"),
    ]

    SOURCE_CHOICES = [
        ("manual", "Manual"),
        ("whatsapp", "WhatsApp"),
        ("mcp", "MCP"),
    ]

    unit = models.ForeignKey("clinics.ClinicUnit", on_delete=models.CASCADE, related_name="appointments")
    professional = models.ForeignKey("professionals.Professional", on_delete=models.CASCADE, related_name="appointments")
    patient = models.ForeignKey("patients.Patient", on_delete=models.CASCADE, related_name="appointments")
    procedure = models.ForeignKey("procedures.ProcedureType", on_delete=models.CASCADE, related_name="appointments")
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default=STATUS_SCHEDULED)
    scheduled_start = models.DateTimeField()
    scheduled_end = models.DateTimeField()
    source = models.CharField(max_length=30, choices=SOURCE_CHOICES, default="manual")
    notes = models.TextField(blank=True)
    cancellation_reason = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey("users.User", on_delete=models.SET_NULL, related_name="appointments_created", null=True, blank=True)
    updated_by = models.ForeignKey("users.User", on_delete=models.SET_NULL, related_name="appointments_updated", null=True, blank=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["scheduled_start"]

    def __str__(self) -> str:
        return f"{self.patient.full_name} - {self.scheduled_start}"


class AppointmentStatusHistory(TimeStampedModel):
    EVENT_CHOICES = [
        ("created", "Criada"),
        ("status_changed", "Status alterado"),
        ("rescheduled", "Remarcada"),
        ("updated", "Atualizada"),
    ]

    appointment = models.ForeignKey("appointments.Appointment", on_delete=models.CASCADE, related_name="history")
    actor = models.ForeignKey("users.User", on_delete=models.SET_NULL, related_name="appointment_history_events", null=True, blank=True)
    event_type = models.CharField(max_length=30, choices=EVENT_CHOICES)
    from_status = models.CharField(max_length=30, blank=True)
    to_status = models.CharField(max_length=30, blank=True)
    notes = models.TextField(blank=True)
    payload = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at"]


class ReminderJob(TenantScopedModel):
    CHANNEL_CHOICES = [("email", "Email"), ("sms", "SMS"), ("whatsapp", "WhatsApp")]
    STATUS_CHOICES = [("pending", "Pendente"), ("sent", "Enviado"), ("failed", "Falhou")]

    appointment = models.ForeignKey("appointments.Appointment", on_delete=models.CASCADE, related_name="reminder_jobs")
    channel = models.CharField(max_length=30, choices=CHANNEL_CHOICES, default="whatsapp")
    scheduled_for = models.DateTimeField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")

    class Meta:
        ordering = ["scheduled_for"]
