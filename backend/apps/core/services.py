from datetime import date as date_cls
from datetime import datetime, timedelta

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.appointments.models import Appointment, AppointmentStatusHistory
from apps.auditing.models import AuditLog
from apps.clinics.models import ClinicUnitOperatingHour
from apps.notifications.models import Notification
from apps.patients.models import Patient
from apps.pricing.models import ProcedurePrice
from apps.procedures.models import ProcedureEligibility, ProcedureType
from apps.professionals.models import Professional, ProfessionalSchedule, ProfessionalUnitAssignment, ScheduleBlock


ACTIVE_APPOINTMENT_STATUSES = [
    Appointment.STATUS_SCHEDULED,
    Appointment.STATUS_CONFIRMED,
]


def aware_combine(day: date_cls, time_value):
    current_tz = timezone.get_current_timezone()
    return timezone.make_aware(datetime.combine(day, time_value), current_tz)


def log_action(*, tenant, actor, entity_type: str, entity_id: str, action: str, path: str = "", metadata=None):
    AuditLog.objects.create(
        tenant=tenant,
        actor=actor,
        entity_type=entity_type,
        entity_id=str(entity_id),
        action=action,
        path=path,
        metadata=metadata or {},
    )


def get_duration_and_buffers(*, procedure: ProcedureType, professional: Professional | None = None):
    duration = procedure.duration_minutes
    buffer_before = procedure.buffer_before_minutes
    buffer_after = procedure.buffer_after_minutes
    if professional:
        buffer_before = max(buffer_before, professional.default_buffer_before)
        buffer_after = max(buffer_after, professional.default_buffer_after)
    return duration, buffer_before, buffer_after


def ensure_procedure_eligibility(*, tenant, professional, procedure):
    if procedure.tenant_id != tenant.id or professional.tenant_id != tenant.id:
        raise ValidationError("Profissional ou procedimento fora do tenant.")
    if ProcedureEligibility.objects.filter(tenant=tenant, procedure=procedure).exists():
        allowed = ProcedureEligibility.objects.filter(
            tenant=tenant,
            procedure=procedure,
            professional=professional,
        ).exists()
        if not allowed:
            raise ValidationError("Este profissional nao esta habilitado para o procedimento informado.")


def ensure_patient_dedup(*, tenant, cpf=None, phone=None, exclude_id=None):
    query = Q()
    if cpf:
        query |= Q(cpf=cpf)
    if phone:
        query |= Q(phone=phone)
    if not query:
        return
    queryset = Patient.objects.filter(tenant=tenant).filter(query)
    if exclude_id:
        queryset = queryset.exclude(id=exclude_id)
    if queryset.exists():
        raise ValidationError("Ja existe um paciente com o mesmo CPF ou telefone nesta clinica.")


def ensure_in_operating_hours(*, tenant, unit, professional, start_at, end_at):
    weekday = start_at.weekday()
    unit_hours = ClinicUnitOperatingHour.objects.filter(
        tenant=tenant,
        unit=unit,
        weekday=weekday,
        is_closed=False,
    ).first()
    if not unit_hours:
        raise ValidationError("A unidade nao possui horario de funcionamento configurado para este dia.")

    if start_at.time() < unit_hours.open_time or end_at.time() > unit_hours.close_time:
        raise ValidationError("O horario solicitado esta fora do funcionamento da unidade.")

    schedules = ProfessionalSchedule.objects.filter(
        tenant=tenant,
        professional=professional,
        unit=unit,
        weekday=weekday,
        is_available=True,
    )
    schedule_match = False
    for schedule in schedules:
        if start_at.time() >= schedule.start_time and end_at.time() <= schedule.end_time:
            schedule_match = True
            break
    if not schedule_match:
        raise ValidationError("O profissional nao possui agenda ativa para este horario.")


def ensure_no_schedule_conflicts(*, tenant, professional, unit, start_at, end_at, appointment_id=None):
    blocked = ScheduleBlock.objects.filter(
        tenant=tenant,
        professional=professional,
        starts_at__lt=end_at,
        ends_at__gt=start_at,
    )
    if unit:
        blocked = blocked.filter(Q(unit=unit) | Q(unit__isnull=True))
    if blocked.exists():
        raise ValidationError("Existe um bloqueio na agenda do profissional para este periodo.")

    appointments = Appointment.objects.select_for_update().filter(
        tenant=tenant,
        professional=professional,
        status__in=ACTIVE_APPOINTMENT_STATUSES,
        scheduled_start__lt=end_at,
        scheduled_end__gt=start_at,
    )
    if appointment_id:
        appointments = appointments.exclude(id=appointment_id)
    if appointments.exists():
        raise ValidationError("Ja existe um agendamento conflitante para o profissional neste periodo.")


@transaction.atomic
def create_appointment(*, tenant, actor, unit, professional, patient, procedure, scheduled_start, source="manual", notes=""):
    if unit.tenant_id != tenant.id or patient.tenant_id != tenant.id:
        raise ValidationError("Unidade ou paciente fora do tenant.")
    if not ProfessionalUnitAssignment.objects.filter(
        tenant=tenant,
        professional=professional,
        unit=unit,
    ).exists():
        raise ValidationError("O profissional nao esta vinculado a esta unidade.")
    ensure_procedure_eligibility(tenant=tenant, professional=professional, procedure=procedure)
    duration, buffer_before, buffer_after = get_duration_and_buffers(
        procedure=procedure,
        professional=professional,
    )
    effective_start = scheduled_start - timedelta(minutes=buffer_before)
    effective_end = scheduled_start + timedelta(minutes=duration + buffer_after)
    scheduled_end = scheduled_start + timedelta(minutes=duration)
    ensure_in_operating_hours(
        tenant=tenant,
        unit=unit,
        professional=professional,
        start_at=scheduled_start,
        end_at=scheduled_end,
    )
    ensure_no_schedule_conflicts(
        tenant=tenant,
        professional=professional,
        unit=unit,
        start_at=effective_start,
        end_at=effective_end,
    )
    appointment = Appointment.objects.create(
        tenant=tenant,
        unit=unit,
        professional=professional,
        patient=patient,
        procedure=procedure,
        scheduled_start=scheduled_start,
        scheduled_end=scheduled_end,
        source=source,
        notes=notes,
        created_by=actor,
        updated_by=actor,
    )
    AppointmentStatusHistory.objects.create(
        appointment=appointment,
        actor=actor,
        event_type="created",
        to_status=appointment.status,
    )
    Notification.objects.create(
        tenant=tenant,
        user=actor,
        title="Novo agendamento criado",
        body=f"{patient.full_name} agendado para {scheduled_start.strftime('%d/%m/%Y %H:%M')}.",
        type="info",
    )
    return appointment


@transaction.atomic
def update_appointment_status(*, appointment, actor, new_status, notes=""):
    previous_status = appointment.status
    appointment.status = new_status
    if new_status == Appointment.STATUS_CONFIRMED:
        appointment.confirmed_at = timezone.now()
    if new_status == Appointment.STATUS_CANCELED:
        appointment.cancellation_reason = notes
    appointment.updated_by = actor
    appointment.save(update_fields=["status", "confirmed_at", "cancellation_reason", "updated_by", "updated_at"])
    AppointmentStatusHistory.objects.create(
        appointment=appointment,
        actor=actor,
        event_type="status_changed",
        from_status=previous_status,
        to_status=new_status,
        notes=notes,
    )
    return appointment


@transaction.atomic
def reschedule_appointment(*, appointment, actor, new_start):
    duration, buffer_before, buffer_after = get_duration_and_buffers(
        procedure=appointment.procedure,
        professional=appointment.professional,
    )
    new_end = new_start + timedelta(minutes=duration)
    effective_start = new_start - timedelta(minutes=buffer_before)
    effective_end = new_start + timedelta(minutes=duration + buffer_after)

    ensure_in_operating_hours(
        tenant=appointment.tenant,
        unit=appointment.unit,
        professional=appointment.professional,
        start_at=new_start,
        end_at=new_end,
    )
    ensure_no_schedule_conflicts(
        tenant=appointment.tenant,
        professional=appointment.professional,
        unit=appointment.unit,
        start_at=effective_start,
        end_at=effective_end,
        appointment_id=appointment.id,
    )

    old_start = appointment.scheduled_start
    old_end = appointment.scheduled_end
    appointment.scheduled_start = new_start
    appointment.scheduled_end = new_end
    appointment.status = Appointment.STATUS_SCHEDULED
    appointment.updated_by = actor
    appointment.save(update_fields=["scheduled_start", "scheduled_end", "status", "updated_by", "updated_at"])
    AppointmentStatusHistory.objects.create(
        appointment=appointment,
        actor=actor,
        event_type="rescheduled",
        from_status=appointment.status,
        to_status=Appointment.STATUS_SCHEDULED,
        payload={
            "previous_start": old_start.isoformat(),
            "previous_end": old_end.isoformat(),
            "new_start": new_start.isoformat(),
            "new_end": new_end.isoformat(),
        },
    )
    return appointment


@transaction.atomic
def update_appointment_details(
    *,
    appointment,
    actor,
    unit=None,
    professional=None,
    patient=None,
    procedure=None,
    scheduled_start=None,
    notes=None,
    source=None,
):
    tenant = appointment.tenant
    unit = unit or appointment.unit
    professional = professional or appointment.professional
    patient = patient or appointment.patient
    procedure = procedure or appointment.procedure
    scheduled_start = scheduled_start or appointment.scheduled_start

    if unit.tenant_id != tenant.id or patient.tenant_id != tenant.id:
        raise ValidationError("Unidade ou paciente fora da clínica.")
    if professional.tenant_id != tenant.id or procedure.tenant_id != tenant.id:
        raise ValidationError("Profissional ou procedimento fora da clínica.")

    if not ProfessionalUnitAssignment.objects.filter(
        tenant=tenant,
        professional=professional,
        unit=unit,
    ).exists():
        raise ValidationError("O profissional não está vinculado a esta unidade.")

    ensure_procedure_eligibility(tenant=tenant, professional=professional, procedure=procedure)

    duration, buffer_before, buffer_after = get_duration_and_buffers(
        procedure=procedure,
        professional=professional,
    )
    scheduled_end = scheduled_start + timedelta(minutes=duration)
    effective_start = scheduled_start - timedelta(minutes=buffer_before)
    effective_end = scheduled_start + timedelta(minutes=duration + buffer_after)

    ensure_in_operating_hours(
        tenant=tenant,
        unit=unit,
        professional=professional,
        start_at=scheduled_start,
        end_at=scheduled_end,
    )
    ensure_no_schedule_conflicts(
        tenant=tenant,
        professional=professional,
        unit=unit,
        start_at=effective_start,
        end_at=effective_end,
        appointment_id=appointment.id,
    )

    previous_snapshot = {
        "unit_id": appointment.unit_id,
        "professional_id": appointment.professional_id,
        "patient_id": appointment.patient_id,
        "procedure_id": appointment.procedure_id,
        "scheduled_start": appointment.scheduled_start.isoformat(),
        "scheduled_end": appointment.scheduled_end.isoformat(),
        "notes": appointment.notes,
        "source": appointment.source,
        "status": appointment.status,
    }

    appointment.unit = unit
    appointment.professional = professional
    appointment.patient = patient
    appointment.procedure = procedure
    appointment.scheduled_start = scheduled_start
    appointment.scheduled_end = scheduled_end
    appointment.notes = notes if notes is not None else appointment.notes
    appointment.source = source if source is not None else appointment.source
    appointment.updated_by = actor

    schedule_changed = (
        appointment.unit_id != previous_snapshot["unit_id"]
        or appointment.professional_id != previous_snapshot["professional_id"]
        or appointment.procedure_id != previous_snapshot["procedure_id"]
        or appointment.scheduled_start.isoformat() != previous_snapshot["scheduled_start"]
    )
    if schedule_changed:
        appointment.status = Appointment.STATUS_SCHEDULED
        appointment.confirmed_at = None
        appointment.cancellation_reason = ""

    appointment.save(
        update_fields=[
            "unit",
            "professional",
            "patient",
            "procedure",
            "scheduled_start",
            "scheduled_end",
            "notes",
            "source",
            "status",
            "confirmed_at",
            "cancellation_reason",
            "updated_by",
            "updated_at",
        ]
    )
    AppointmentStatusHistory.objects.create(
        appointment=appointment,
        actor=actor,
        event_type="updated",
        from_status=previous_snapshot["status"],
        to_status=appointment.status,
        payload={
            "previous": previous_snapshot,
            "current": {
                "unit_id": appointment.unit_id,
                "professional_id": appointment.professional_id,
                "patient_id": appointment.patient_id,
                "procedure_id": appointment.procedure_id,
                "scheduled_start": appointment.scheduled_start.isoformat(),
                "scheduled_end": appointment.scheduled_end.isoformat(),
                "notes": appointment.notes,
                "source": appointment.source,
                "status": appointment.status,
            },
        },
    )
    return appointment


def resolve_procedure_price(*, tenant, procedure, unit=None, professional=None, insurance_plan=None):
    tables = []
    if insurance_plan:
        tables.extend(
            list(
                ProcedurePrice.objects.filter(
                    tenant=tenant,
                    price_table__scope_type="insurance",
                    price_table__insurance_plan=insurance_plan,
                    procedure=procedure,
                    price_table__active=True,
                )
            )
        )
    if professional:
        tables.extend(
            list(
                ProcedurePrice.objects.filter(
                    tenant=tenant,
                    price_table__scope_type="professional",
                    price_table__professional=professional,
                    procedure=procedure,
                    price_table__active=True,
                )
            )
        )
    if unit:
        tables.extend(
            list(
                ProcedurePrice.objects.filter(
                    tenant=tenant,
                    price_table__scope_type="unit",
                    price_table__unit=unit,
                    procedure=procedure,
                    price_table__active=True,
                )
            )
        )
    tenant_price = ProcedurePrice.objects.filter(
        tenant=tenant,
        price_table__scope_type="tenant",
        procedure=procedure,
        price_table__active=True,
    ).first()
    if tables:
        return tables[0]
    return tenant_price


def build_availability(*, tenant, professional, unit, day, procedure=None):
    weekday = day.weekday()
    schedules = ProfessionalSchedule.objects.filter(
        tenant=tenant,
        professional=professional,
        unit=unit,
        weekday=weekday,
        is_available=True,
    ).order_by("start_time")

    unit_hours = ClinicUnitOperatingHour.objects.filter(
        tenant=tenant,
        unit=unit,
        weekday=weekday,
        is_closed=False,
    ).first()
    if not schedules.exists() or not unit_hours:
        return []

    duration = tenant.settings.appointment_slot_minutes if hasattr(tenant, "settings") else 30
    buffer_before = 0
    buffer_after = 0
    if procedure:
        duration, buffer_before, buffer_after = get_duration_and_buffers(
            procedure=procedure,
            professional=professional,
        )

    active_appointments = Appointment.objects.filter(
        tenant=tenant,
        professional=professional,
        status__in=ACTIVE_APPOINTMENT_STATUSES,
        scheduled_start__date=day,
    )
    blocks = ScheduleBlock.objects.filter(
        tenant=tenant,
        professional=professional,
        starts_at__date=day,
    )

    slots = []
    for schedule in schedules:
        start_dt = aware_combine(day, max(schedule.start_time, unit_hours.open_time))
        end_dt = aware_combine(day, min(schedule.end_time, unit_hours.close_time))
        current = start_dt
        slot_minutes = schedule.slot_minutes or duration

        while current + timedelta(minutes=duration) <= end_dt:
            scheduled_end = current + timedelta(minutes=duration)
            effective_start = current - timedelta(minutes=buffer_before)
            effective_end = current + timedelta(minutes=duration + buffer_after)

            has_appointment_conflict = active_appointments.filter(
                scheduled_start__lt=effective_end,
                scheduled_end__gt=effective_start,
            ).exists()
            has_block_conflict = blocks.filter(
                starts_at__lt=effective_end,
                ends_at__gt=effective_start,
            ).exists()

            if not has_appointment_conflict and not has_block_conflict:
                slots.append(
                    {
                        "start": current,
                        "end": scheduled_end,
                        "label": current.strftime("%H:%M"),
                    }
                )
            current += timedelta(minutes=slot_minutes)
    return slots
