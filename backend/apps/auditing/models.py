from django.db import models

from apps.core.models import TimeStampedModel


class AuditLog(TimeStampedModel):
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.CASCADE, related_name="audit_logs")
    actor = models.ForeignKey("users.User", on_delete=models.SET_NULL, related_name="audit_logs", null=True, blank=True)
    entity_type = models.CharField(max_length=80)
    entity_id = models.CharField(max_length=80)
    action = models.CharField(max_length=80)
    path = models.CharField(max_length=255, blank=True)
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at"]
