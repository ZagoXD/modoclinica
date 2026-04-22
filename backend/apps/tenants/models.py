from django.db import models

from apps.core.models import TimeStampedModel


class Tenant(TimeStampedModel):
    name = models.CharField(max_length=150)
    slug = models.SlugField(unique=True)
    legal_name = models.CharField(max_length=200, blank=True)
    document = models.CharField(max_length=30, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=20, blank=True)
    whatsapp_number = models.CharField(max_length=20, blank=True)
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class TenantSettings(TimeStampedModel):
    tenant = models.OneToOneField("tenants.Tenant", on_delete=models.CASCADE, related_name="settings")
    public_description = models.TextField(blank=True)
    booking_instructions = models.TextField(blank=True)
    cancellation_policy = models.TextField(blank=True)
    address_line_1 = models.CharField(max_length=200, blank=True)
    address_line_2 = models.CharField(max_length=200, blank=True)
    neighborhood = models.CharField(max_length=100, blank=True)
    city = models.CharField(max_length=80, blank=True)
    state = models.CharField(max_length=80, blank=True)
    zipcode = models.CharField(max_length=20, blank=True)
    appointment_slot_minutes = models.PositiveIntegerField(default=30)
    default_buffer_before = models.PositiveIntegerField(default=0)
    default_buffer_after = models.PositiveIntegerField(default=0)

    def __str__(self) -> str:
        return f"Configuracoes de {self.tenant.name}"
