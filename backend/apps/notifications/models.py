from django.db import models

from apps.core.models import TenantScopedModel


class Notification(TenantScopedModel):
    TYPE_CHOICES = [
        ("info", "Informacao"),
        ("warning", "Aviso"),
        ("handoff", "Handoff"),
    ]

    user = models.ForeignKey("users.User", on_delete=models.CASCADE, related_name="notifications", null=True, blank=True)
    title = models.CharField(max_length=150)
    body = models.TextField()
    type = models.CharField(max_length=30, choices=TYPE_CHOICES, default="info")
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]


class HandoffTicket(TenantScopedModel):
    STATUS_CHOICES = [("open", "Aberto"), ("resolved", "Resolvido")]

    patient = models.ForeignKey("patients.Patient", on_delete=models.SET_NULL, related_name="handoff_tickets", null=True, blank=True)
    created_by = models.ForeignKey("users.User", on_delete=models.SET_NULL, related_name="handoff_tickets", null=True, blank=True)
    reason = models.CharField(max_length=200)
    conversation_summary = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="open")

    class Meta:
        ordering = ["-created_at"]
