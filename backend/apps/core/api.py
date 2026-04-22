from datetime import datetime, time, timedelta

from django.db import transaction
from django.db.models import Count, Q
from django.urls import include, path
from django.utils.dateparse import parse_date, parse_datetime
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.routers import DefaultRouter
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenRefreshView

from apps.appointments.models import Appointment, ReminderJob
from apps.clinics.models import ClinicUnit, ClinicUnitOperatingHour
from apps.core.permissions import RolePermission
from apps.core.serializers import (
    AppointmentSerializer,
    AvailabilitySerializer,
    CancelSerializer,
    ClinicUnitOperatingHourSerializer,
    ClinicUnitSerializer,
    CurrentUserSerializer,
    HandoffTicketSerializer,
    InsurancePlanSerializer,
    InsuranceProviderSerializer,
    LoginSerializer,
    NotificationSerializer,
    PatientNoteSerializer,
    PatientSerializer,
    PermissionSerializer,
    PriceTableSerializer,
    ProcedureEligibilitySerializer,
    ProcedurePriceSerializer,
    ProcedureTypeSerializer,
    ProfessionalScheduleSerializer,
    ProfessionalSerializer,
    ProfessionalUnitAssignmentSerializer,
    ReminderJobSerializer,
    RescheduleSerializer,
    ResponsiblePartySerializer,
    RoleSerializer,
    ScheduleBlockSerializer,
    SpecialtySerializer,
    TenantSerializer,
    TenantSettingsSerializer,
    UserSerializer,
)
from apps.core.services import (
    build_availability,
    create_appointment,
    log_action,
    reschedule_appointment,
    update_appointment_details,
    update_appointment_status,
)
from apps.notifications.models import HandoffTicket, Notification
from apps.patients.models import Patient, PatientNote, ResponsibleParty
from apps.pricing.models import InsurancePlan, InsuranceProvider, PriceTable, ProcedurePrice
from apps.procedures.models import ProcedureEligibility, ProcedureType
from apps.professionals.models import Professional, ProfessionalSchedule, ProfessionalUnitAssignment, ScheduleBlock, Specialty
from apps.tenants.models import Tenant, TenantSettings
from apps.users.models import Permission, Role, User


class TenantScopedViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated, RolePermission]
    required_permission_map = {
        "list": "",
        "retrieve": "",
        "create": "",
        "update": "",
        "partial_update": "",
        "destroy": "",
    }

    def get_queryset(self):
        queryset = super().get_queryset()
        if not self.request.tenant:
            return queryset.none()
        return queryset.filter(tenant=self.request.tenant)

    def _ensure_related_tenant(self, serializer):
        tenant = self.request.tenant
        for value in serializer.validated_data.values():
            if hasattr(value, "tenant_id") and value.tenant_id and value.tenant_id != tenant.id:
                raise ValidationError("Relacionamento fora do tenant.")
            if isinstance(value, list):
                for item in value:
                    if hasattr(item, "tenant_id") and item.tenant_id and item.tenant_id != tenant.id:
                        raise ValidationError("Relacionamento fora do tenant.")

    def perform_create(self, serializer):
        self._ensure_related_tenant(serializer)
        instance = serializer.save(tenant=self.request.tenant)
        log_action(
            tenant=self.request.tenant,
            actor=self.request.user,
            entity_type=instance.__class__.__name__,
            entity_id=instance.pk,
            action="create",
            path=self.request.path,
        )

    def perform_update(self, serializer):
        self._ensure_related_tenant(serializer)
        instance = serializer.save()
        log_action(
            tenant=self.request.tenant,
            actor=self.request.user,
            entity_type=instance.__class__.__name__,
            entity_id=instance.pk,
            action="update",
            path=self.request.path,
        )

    def perform_destroy(self, instance):
        log_action(
            tenant=self.request.tenant,
            actor=self.request.user,
            entity_type=instance.__class__.__name__,
            entity_id=instance.pk,
            action="delete",
            path=self.request.path,
        )
        instance.delete()


class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        log_action(
            tenant=user.tenant,
            actor=user,
            entity_type="User",
            entity_id=user.pk,
            action="login",
            path=request.path,
        )
        return Response(
            {
                "access": serializer.validated_data["access"],
                "refresh": serializer.validated_data["refresh"],
                "user": CurrentUserSerializer(user).data,
            }
        )


class CurrentUserView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(CurrentUserSerializer(request.user).data)


class DashboardSummaryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        tenant = request.tenant
        today = timezone.localdate()
        appointments_today = Appointment.objects.filter(tenant=tenant, scheduled_start__date=today)
        data = {
            "tenant": TenantSerializer(tenant).data,
            "metrics": {
                "patients": Patient.objects.filter(tenant=tenant).count(),
                "professionals": Professional.objects.filter(tenant=tenant).count(),
                "procedures": ProcedureType.objects.filter(tenant=tenant).count(),
                "appointments_today": appointments_today.count(),
                "pending_confirmations": appointments_today.filter(status=Appointment.STATUS_SCHEDULED).count(),
            },
            "today_appointments": AppointmentSerializer(appointments_today.order_by("scheduled_start")[:8], many=True).data,
        }
        return Response(data)


class TenantSettingsView(APIView):
    permission_classes = [IsAuthenticated, RolePermission]
    required_permission_method_map = {
        "GET": "",
        "PATCH": "manage_tenant",
    }

    def get(self, request):
        settings, _ = TenantSettings.objects.get_or_create(tenant=request.tenant)
        return Response(TenantSettingsSerializer(settings).data)

    def patch(self, request):
        settings, _ = TenantSettings.objects.get_or_create(tenant=request.tenant)
        serializer = TenantSettingsSerializer(settings, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class ClinicPublicInfoView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        tenant = request.tenant
        if not tenant:
            return Response({"detail": "Tenant nao encontrado."}, status=status.HTTP_404_NOT_FOUND)
        units = ClinicUnit.objects.filter(tenant=tenant, active=True)
        settings, _ = TenantSettings.objects.get_or_create(tenant=tenant)
        return Response(
            {
                "tenant": TenantSerializer(tenant).data,
                "settings": TenantSettingsSerializer(settings).data,
                "units": ClinicUnitSerializer(units, many=True).data,
                "procedures": ProcedureTypeSerializer(
                    ProcedureType.objects.filter(tenant=tenant, active=True),
                    many=True,
                ).data,
            }
        )


class AvailabilityView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = AvailabilitySerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        professional = Professional.objects.get(tenant=request.tenant, pk=serializer.validated_data["professional"])
        unit = ClinicUnit.objects.get(tenant=request.tenant, pk=serializer.validated_data["unit"])
        procedure = None
        procedure_id = serializer.validated_data.get("procedure")
        if procedure_id:
            procedure = ProcedureType.objects.get(tenant=request.tenant, pk=procedure_id)
        slots = build_availability(
            tenant=request.tenant,
            professional=professional,
            unit=unit,
            day=serializer.validated_data["date"],
            procedure=procedure,
        )
        return Response(
            [
                {
                    "start": slot["start"].isoformat(),
                    "end": slot["end"].isoformat(),
                    "label": slot["label"],
                }
                for slot in slots
            ]
        )


class TenantViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = TenantSerializer
    permission_classes = [IsAuthenticated]
    queryset = Tenant.objects.filter(active=True)

    def get_queryset(self):
        return Tenant.objects.filter(pk=self.request.tenant.pk)


class UserViewSet(TenantScopedViewSet):
    queryset = User.objects.select_related("tenant", "role", "unit")
    serializer_class = UserSerializer
    required_permission_map = {
        "list": "manage_users",
        "retrieve": "manage_users",
        "create": "manage_users",
        "update": "manage_users",
        "partial_update": "manage_users",
        "destroy": "manage_users",
    }

    def get_queryset(self):
        return User.objects.filter(tenant=self.request.tenant).select_related("role", "unit")

    def perform_create(self, serializer):
        self._ensure_related_tenant(serializer)
        instance = serializer.save(tenant=self.request.tenant)
        log_action(
            tenant=self.request.tenant,
            actor=self.request.user,
            entity_type="User",
            entity_id=instance.pk,
            action="create",
            path=self.request.path,
        )


class RoleViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Role.objects.prefetch_related("permissions")
    serializer_class = RoleSerializer
    permission_classes = [IsAuthenticated]


class PermissionViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Permission.objects.all()
    serializer_class = PermissionSerializer
    permission_classes = [IsAuthenticated]


class ClinicUnitViewSet(TenantScopedViewSet):
    queryset = ClinicUnit.objects.all()
    serializer_class = ClinicUnitSerializer
    required_permission_map = {
        "list": "",
        "retrieve": "",
        "create": "manage_tenant",
        "update": "manage_tenant",
        "partial_update": "manage_tenant",
        "destroy": "manage_tenant",
    }


class ClinicUnitOperatingHourViewSet(TenantScopedViewSet):
    queryset = ClinicUnitOperatingHour.objects.all()
    serializer_class = ClinicUnitOperatingHourSerializer
    required_permission_map = ClinicUnitViewSet.required_permission_map


class SpecialtyViewSet(TenantScopedViewSet):
    queryset = Specialty.objects.all()
    serializer_class = SpecialtySerializer
    required_permission_map = {
        "list": "",
        "retrieve": "",
        "create": "manage_catalog",
        "update": "manage_catalog",
        "partial_update": "manage_catalog",
        "destroy": "manage_catalog",
    }


class ProfessionalViewSet(TenantScopedViewSet):
    queryset = Professional.objects.prefetch_related("specialties")
    serializer_class = ProfessionalSerializer
    required_permission_map = {
        "list": "",
        "retrieve": "",
        "create": "manage_professionals",
        "update": "manage_professionals",
        "partial_update": "manage_professionals",
        "destroy": "manage_professionals",
    }


class ProfessionalUnitAssignmentViewSet(TenantScopedViewSet):
    queryset = ProfessionalUnitAssignment.objects.all()
    serializer_class = ProfessionalUnitAssignmentSerializer
    required_permission_map = ProfessionalViewSet.required_permission_map


class ProfessionalScheduleViewSet(TenantScopedViewSet):
    queryset = ProfessionalSchedule.objects.all()
    serializer_class = ProfessionalScheduleSerializer
    required_permission_map = ProfessionalViewSet.required_permission_map


class ScheduleBlockViewSet(TenantScopedViewSet):
    queryset = ScheduleBlock.objects.all()
    serializer_class = ScheduleBlockSerializer
    required_permission_map = ProfessionalViewSet.required_permission_map


class InsuranceProviderViewSet(TenantScopedViewSet):
    queryset = InsuranceProvider.objects.all()
    serializer_class = InsuranceProviderSerializer
    required_permission_map = {
        "list": "",
        "retrieve": "",
        "create": "manage_catalog",
        "update": "manage_catalog",
        "partial_update": "manage_catalog",
        "destroy": "manage_catalog",
    }


class InsurancePlanViewSet(TenantScopedViewSet):
    queryset = InsurancePlan.objects.all()
    serializer_class = InsurancePlanSerializer
    required_permission_map = InsuranceProviderViewSet.required_permission_map


class PatientViewSet(TenantScopedViewSet):
    queryset = Patient.objects.select_related("insurance_plan")
    serializer_class = PatientSerializer
    search_fields = ["full_name", "cpf", "phone", "email"]
    required_permission_map = {
        "list": "manage_patients",
        "retrieve": "manage_patients",
        "create": "manage_patients",
        "update": "manage_patients",
        "partial_update": "manage_patients",
        "destroy": "manage_patients",
    }


class ResponsiblePartyViewSet(TenantScopedViewSet):
    queryset = ResponsibleParty.objects.all()
    serializer_class = ResponsiblePartySerializer
    required_permission_map = PatientViewSet.required_permission_map


class PatientNoteViewSet(TenantScopedViewSet):
    queryset = PatientNote.objects.select_related("author")
    serializer_class = PatientNoteSerializer
    required_permission_map = PatientViewSet.required_permission_map

    def perform_create(self, serializer):
        self._ensure_related_tenant(serializer)
        instance = serializer.save(tenant=self.request.tenant, author=self.request.user)
        log_action(
            tenant=self.request.tenant,
            actor=self.request.user,
            entity_type="PatientNote",
            entity_id=instance.pk,
            action="create",
            path=self.request.path,
        )


class ProcedureTypeViewSet(TenantScopedViewSet):
    queryset = ProcedureType.objects.select_related("specialty")
    serializer_class = ProcedureTypeSerializer
    required_permission_map = {
        "list": "",
        "retrieve": "",
        "create": "manage_catalog",
        "update": "manage_catalog",
        "partial_update": "manage_catalog",
        "destroy": "manage_catalog",
    }


class ProcedureEligibilityViewSet(TenantScopedViewSet):
    queryset = ProcedureEligibility.objects.all()
    serializer_class = ProcedureEligibilitySerializer
    required_permission_map = ProcedureTypeViewSet.required_permission_map


class PriceTableViewSet(TenantScopedViewSet):
    queryset = PriceTable.objects.all()
    serializer_class = PriceTableSerializer
    required_permission_map = ProcedureTypeViewSet.required_permission_map


class ProcedurePriceViewSet(TenantScopedViewSet):
    queryset = ProcedurePrice.objects.all()
    serializer_class = ProcedurePriceSerializer
    required_permission_map = ProcedureTypeViewSet.required_permission_map


class AppointmentViewSet(TenantScopedViewSet):
    queryset = Appointment.objects.select_related("patient", "professional", "procedure", "unit")
    serializer_class = AppointmentSerializer
    search_fields = ["patient__full_name", "notes"]
    ordering_fields = ["scheduled_start", "status"]
    required_permission_map = {
        "list": "manage_appointments",
        "retrieve": "manage_appointments",
        "create": "manage_appointments",
        "update": "manage_appointments",
        "partial_update": "manage_appointments",
        "destroy": "manage_appointments",
    }

    def _parse_range_value(self, value):
        if not value:
            return None
        parsed_datetime = parse_datetime(value)
        if parsed_datetime:
            if timezone.is_naive(parsed_datetime):
                return timezone.make_aware(parsed_datetime, timezone.get_current_timezone())
            return parsed_datetime
        parsed_date = parse_date(value)
        if parsed_date:
            return timezone.make_aware(datetime.combine(parsed_date, time.min), timezone.get_current_timezone())
        return None

    def get_queryset(self):
        queryset = super().get_queryset()
        day = self.request.query_params.get("date")
        start_param = self.request.query_params.get("start")
        end_param = self.request.query_params.get("end")
        status_param = self.request.query_params.get("status")
        professional_id = self.request.query_params.get("professional")
        if day:
            queryset = queryset.filter(scheduled_start__date=day)
        elif start_param and end_param:
            start_at = self._parse_range_value(start_param)
            end_at = self._parse_range_value(end_param)
            if not start_at or not end_at:
                raise ValidationError("Intervalo de agenda inválido.")
            queryset = queryset.filter(scheduled_start__lt=end_at, scheduled_end__gt=start_at)
        else:
            today = timezone.localdate()
            history_start = timezone.make_aware(
                datetime.combine(today - timedelta(days=30), time.min),
                timezone.get_current_timezone(),
            )
            future_end = timezone.make_aware(
                datetime.combine(today + timedelta(days=60), time.max),
                timezone.get_current_timezone(),
            )
            queryset = queryset.filter(scheduled_start__lte=future_end, scheduled_end__gte=history_start)
        if status_param:
            queryset = queryset.filter(status=status_param)
        if professional_id:
            queryset = queryset.filter(professional_id=professional_id)
        return queryset

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        appointment = create_appointment(
            tenant=request.tenant,
            actor=request.user,
            unit=serializer.validated_data["unit"],
            professional=serializer.validated_data["professional"],
            patient=serializer.validated_data["patient"],
            procedure=serializer.validated_data["procedure"],
            scheduled_start=serializer.validated_data["scheduled_start"],
            source=serializer.validated_data.get("source", "manual"),
            notes=serializer.validated_data.get("notes", ""),
        )
        log_action(
            tenant=request.tenant,
            actor=request.user,
            entity_type="Appointment",
            entity_id=appointment.pk,
            action="create",
            path=request.path,
        )
        return Response(self.get_serializer(appointment).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self._ensure_related_tenant(serializer)

        appointment = update_appointment_details(
            appointment=instance,
            actor=request.user,
            unit=serializer.validated_data.get("unit"),
            professional=serializer.validated_data.get("professional"),
            patient=serializer.validated_data.get("patient"),
            procedure=serializer.validated_data.get("procedure"),
            scheduled_start=serializer.validated_data.get("scheduled_start"),
            notes=serializer.validated_data.get("notes"),
            source=serializer.validated_data.get("source"),
        )
        log_action(
            tenant=request.tenant,
            actor=request.user,
            entity_type="Appointment",
            entity_id=appointment.pk,
            action="update",
            path=request.path,
        )
        return Response(self.get_serializer(appointment).data)

    def partial_update(self, request, *args, **kwargs):
        kwargs["partial"] = True
        return self.update(request, *args, **kwargs)

    @action(detail=True, methods=["post"])
    def confirm(self, request, pk=None):
        appointment = self.get_object()
        update_appointment_status(
            appointment=appointment,
            actor=request.user,
            new_status=Appointment.STATUS_CONFIRMED,
        )
        return Response(self.get_serializer(appointment).data)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        appointment = self.get_object()
        serializer = CancelSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        update_appointment_status(
            appointment=appointment,
            actor=request.user,
            new_status=Appointment.STATUS_CANCELED,
            notes=serializer.validated_data.get("reason", ""),
        )
        return Response(self.get_serializer(appointment).data)

    @action(detail=True, methods=["post"])
    def reschedule(self, request, pk=None):
        appointment = self.get_object()
        serializer = RescheduleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reschedule_appointment(
            appointment=appointment,
            actor=request.user,
            new_start=serializer.validated_data["scheduled_start"],
        )
        return Response(self.get_serializer(appointment).data)

    @action(detail=True, methods=["post"])
    def set_status(self, request, pk=None):
        appointment = self.get_object()
        new_status = request.data.get("status")
        if new_status not in dict(Appointment.STATUS_CHOICES):
            return Response({"detail": "Status invalido."}, status=status.HTTP_400_BAD_REQUEST)
        update_appointment_status(
            appointment=appointment,
            actor=request.user,
            new_status=new_status,
            notes=request.data.get("notes", ""),
        )
        return Response(self.get_serializer(appointment).data)


class ReminderJobViewSet(TenantScopedViewSet):
    queryset = ReminderJob.objects.all()
    serializer_class = ReminderJobSerializer
    required_permission_map = AppointmentViewSet.required_permission_map


class NotificationViewSet(TenantScopedViewSet):
    queryset = Notification.objects.all()
    serializer_class = NotificationSerializer
    required_permission_map = {"list": "", "retrieve": "", "partial_update": ""}

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.request.user.is_superuser:
            return queryset
        return queryset.filter(Q(user=self.request.user) | Q(user__isnull=True))


class HandoffTicketViewSet(TenantScopedViewSet):
    queryset = HandoffTicket.objects.all()
    serializer_class = HandoffTicketSerializer
    required_permission_map = AppointmentViewSet.required_permission_map

    def perform_create(self, serializer):
        self._ensure_related_tenant(serializer)
        instance = serializer.save(tenant=self.request.tenant, created_by=self.request.user)
        Notification.objects.create(
            tenant=self.request.tenant,
            title="Novo handoff humano",
            body=instance.reason,
            type="handoff",
        )


router = DefaultRouter()
router.register("tenants", TenantViewSet, basename="tenants")
router.register("users", UserViewSet, basename="users")
router.register("roles", RoleViewSet, basename="roles")
router.register("permissions", PermissionViewSet, basename="permissions")
router.register("units", ClinicUnitViewSet, basename="units")
router.register("unit-hours", ClinicUnitOperatingHourViewSet, basename="unit-hours")
router.register("specialties", SpecialtyViewSet, basename="specialties")
router.register("professionals", ProfessionalViewSet, basename="professionals")
router.register("professional-assignments", ProfessionalUnitAssignmentViewSet, basename="professional-assignments")
router.register("professional-schedules", ProfessionalScheduleViewSet, basename="professional-schedules")
router.register("schedule-blocks", ScheduleBlockViewSet, basename="schedule-blocks")
router.register("insurance-providers", InsuranceProviderViewSet, basename="insurance-providers")
router.register("insurance-plans", InsurancePlanViewSet, basename="insurance-plans")
router.register("patients", PatientViewSet, basename="patients")
router.register("responsible-parties", ResponsiblePartyViewSet, basename="responsible-parties")
router.register("patient-notes", PatientNoteViewSet, basename="patient-notes")
router.register("procedures", ProcedureTypeViewSet, basename="procedures")
router.register("procedure-eligibilities", ProcedureEligibilityViewSet, basename="procedure-eligibilities")
router.register("price-tables", PriceTableViewSet, basename="price-tables")
router.register("procedure-prices", ProcedurePriceViewSet, basename="procedure-prices")
router.register("appointments", AppointmentViewSet, basename="appointments")
router.register("reminder-jobs", ReminderJobViewSet, basename="reminder-jobs")
router.register("notifications", NotificationViewSet, basename="notifications")
router.register("handoffs", HandoffTicketViewSet, basename="handoffs")

api_urlpatterns = [
    path("auth/login/", LoginView.as_view(), name="auth-login"),
    path("auth/refresh/", TokenRefreshView.as_view(), name="token-refresh"),
    path("me/", CurrentUserView.as_view(), name="current-user"),
    path("dashboard/summary/", DashboardSummaryView.as_view(), name="dashboard-summary"),
    path("tenant/settings/", TenantSettingsView.as_view(), name="tenant-settings"),
    path("availability/", AvailabilityView.as_view(), name="availability"),
    path("clinic/public-info/", ClinicPublicInfoView.as_view(), name="clinic-public-info"),
    path("", include(router.urls)),
]
