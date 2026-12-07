"""Clock-independent local zones for synthetic WhatsApp queue tests."""

from datetime import UTC, datetime

from stack_sql import postgres


def set_whatsapp_local_hour(clinic, hour):
    difference = hour - datetime.now(UTC).hour
    difference = (difference + 12) % 24 - 12
    zone = "Etc/GMT" if difference == 0 else f"Etc/GMT{-difference:+d}"
    postgres(f"UPDATE odonto.clinics SET time_zone='{zone}' WHERE id='{clinic}';")
