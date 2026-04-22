from django.contrib.auth import authenticate
from rest_framework import serializers
from rest_framework_simplejwt.tokens import RefreshToken

from apps.appointments.models import Appointment, AppointmentStatusHistory, ReminderJob
from apps.clinics.models import ClinicUnit, ClinicUnitOperatingHour
from apps.notifications.models import HandoffTicket, Notification
from apps.patients.models import Patient, PatientNote, ResponsibleParty
from apps.pricing.models import InsurancePlan, InsuranceProvider, PriceTable, ProcedurePrice
from apps.procedures.models import ProcedureEligibility, ProcedureType
from apps.professionals.models import Professional, ProfessionalSchedule, ProfessionalUnitAssignment, ScheduleBlock, Specialty
from apps.tenants.models import Tenant, TenantSettings
from apps.users.models import Permission, Role, User
from apps.core.services import ensure_patient_dedup

ROLE_LABELS = {
    "admin": "Administrador",
    "manager": "Gerente",
    "receptionist": "Recepção",
    "dentist": "Dentista",
}


def get_role_label(role):
    if not role:
        return ""
    return ROLE_LABELS.get(role.code, role.name)


class PermissionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Permission
        fields = ["id", "code", "name", "category"]


class RoleSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    permissions = PermissionSerializer(many=True, read_only=True)
    permission_ids = serializers.PrimaryKeyRelatedField(
        source="permissions",
        queryset=Permission.objects.all(),
        many=True,
        required=False,
        write_only=True,
    )

    class Meta:
        model = Role
        fields = ["id", "code", "name", "description", "permissions", "permission_ids"]

    def get_name(self, obj):
        return get_role_label(obj)


class TenantSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = TenantSettings
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class TenantSerializer(serializers.ModelSerializer):
    settings = TenantSettingsSerializer(read_only=True)

    class Meta:
        model = Tenant
        fields = ["id", "name", "slug", "legal_name", "document", "email", "phone", "whatsapp_number", "active", "settings"]


class UserSerializer(serializers.ModelSerializer):
    role_name = serializers.SerializerMethodField()
    role_code = serializers.CharField(source="role.code", read_only=True)
    tenant_name = serializers.CharField(source="tenant.name", read_only=True)
    password = serializers.CharField(write_only=True, required=False)

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "username",
            "first_name",
            "last_name",
            "phone",
            "tenant",
            "tenant_name",
            "unit",
            "role",
            "role_code",
            "role_name",
            "password",
            "is_active",
        ]
        read_only_fields = ["tenant_name", "role_name"]

    def get_role_name(self, obj):
        return get_role_label(obj.role)

    def create(self, validated_data):
        password = validated_data.pop("password", None) or "ChangeMe123!"
        user = User.objects.create_user(password=password, **validated_data)
        return user

    def update(self, instance, validated_data):
        password = validated_data.pop("password", None)
        for field, value in validated_data.items():
            setattr(instance, field, value)
        if password:
            instance.set_password(password)
        instance.save()
        return instance


class CurrentUserSerializer(UserSerializer):
    tenant = TenantSerializer(read_only=True)
    permissions = serializers.SerializerMethodField()

    class Meta(UserSerializer.Meta):
        fields = UserSerializer.Meta.fields + ["permissions"]

    def get_permissions(self, obj):
        if not obj.role:
            return []
        return list(obj.role.permissions.values_list("code", flat=True))


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField()

    def validate(self, attrs):
        user = authenticate(email=attrs["email"], password=attrs["password"])
        if not user:
            raise serializers.ValidationError("Credenciais invalidas.")
        if not user.is_active:
            raise serializers.ValidationError("Usuario inativo.")
        refresh = RefreshToken.for_user(user)
        attrs["user"] = user
        attrs["refresh"] = str(refresh)
        attrs["access"] = str(refresh.access_token)
        return attrs


class ClinicUnitOperatingHourSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClinicUnitOperatingHour
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class ClinicUnitSerializer(serializers.ModelSerializer):
    operating_hours = ClinicUnitOperatingHourSerializer(many=True, read_only=True)

    class Meta:
        model = ClinicUnit
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at", "operating_hours"]


class SpecialtySerializer(serializers.ModelSerializer):
    class Meta:
        model = Specialty
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class ProfessionalSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    specialty_ids = serializers.PrimaryKeyRelatedField(
        source="specialties",
        queryset=Specialty.objects.all(),
        many=True,
        required=False,
        write_only=True,
    )
    specialties = SpecialtySerializer(many=True, read_only=True)

    class Meta:
        model = Professional
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at", "full_name", "specialties"]

    def get_full_name(self, obj):
        return str(obj)


class ProfessionalUnitAssignmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProfessionalUnitAssignment
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class ProfessionalScheduleSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProfessionalSchedule
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class ScheduleBlockSerializer(serializers.ModelSerializer):
    class Meta:
        model = ScheduleBlock
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class InsuranceProviderSerializer(serializers.ModelSerializer):
    class Meta:
        model = InsuranceProvider
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class InsurancePlanSerializer(serializers.ModelSerializer):
    provider_name = serializers.CharField(source="provider.name", read_only=True)

    class Meta:
        model = InsurancePlan
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at", "provider_name"]


class PatientSerializer(serializers.ModelSerializer):
    insurance_plan_name = serializers.CharField(source="insurance_plan.name", read_only=True)

    class Meta:
        model = Patient
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at", "insurance_plan_name"]

    def validate(self, attrs):
        tenant = self.context["request"].tenant
        cpf = attrs.get("cpf", getattr(self.instance, "cpf", None))
        phone = attrs.get("phone", getattr(self.instance, "phone", None))
        ensure_patient_dedup(
            tenant=tenant,
            cpf=cpf,
            phone=phone,
            exclude_id=getattr(self.instance, "id", None),
        )
        return attrs


class ResponsiblePartySerializer(serializers.ModelSerializer):
    class Meta:
        model = ResponsibleParty
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class PatientNoteSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="author.full_name", read_only=True)

    class Meta:
        model = PatientNote
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at", "author_name"]


class ProcedureTypeSerializer(serializers.ModelSerializer):
    specialty_name = serializers.CharField(source="specialty.name", read_only=True)

    class Meta:
        model = ProcedureType
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at", "specialty_name"]


class ProcedureEligibilitySerializer(serializers.ModelSerializer):
    class Meta:
        model = ProcedureEligibility
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class PriceTableSerializer(serializers.ModelSerializer):
    class Meta:
        model = PriceTable
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class ProcedurePriceSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProcedurePrice
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class AppointmentStatusHistorySerializer(serializers.ModelSerializer):
    actor_name = serializers.CharField(source="actor.full_name", read_only=True)

    class Meta:
        model = AppointmentStatusHistory
        fields = "__all__"
        read_only_fields = ["created_at", "updated_at", "actor_name"]


class AppointmentSerializer(serializers.ModelSerializer):
    patient_name = serializers.CharField(source="patient.full_name", read_only=True)
    professional_name = serializers.SerializerMethodField()
    procedure_name = serializers.CharField(source="procedure.name", read_only=True)
    unit_name = serializers.CharField(source="unit.name", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    source_label = serializers.CharField(source="get_source_display", read_only=True)
    history = AppointmentStatusHistorySerializer(many=True, read_only=True)

    class Meta:
        model = Appointment
        fields = "__all__"
        read_only_fields = [
            "tenant",
            "created_at",
            "updated_at",
            "scheduled_end",
            "history",
            "patient_name",
            "procedure_name",
            "unit_name",
            "professional_name",
            "status_label",
            "source_label",
            "created_by",
            "updated_by",
            "confirmed_at",
        ]

    def get_professional_name(self, obj):
        return str(obj.professional)


class ReminderJobSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReminderJob
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class HandoffTicketSerializer(serializers.ModelSerializer):
    class Meta:
        model = HandoffTicket
        fields = "__all__"
        read_only_fields = ["tenant", "created_at", "updated_at"]


class RescheduleSerializer(serializers.Serializer):
    scheduled_start = serializers.DateTimeField()


class CancelSerializer(serializers.Serializer):
    reason = serializers.CharField(required=False, allow_blank=True)


class AvailabilitySerializer(serializers.Serializer):
    professional = serializers.IntegerField()
    unit = serializers.IntegerField()
    procedure = serializers.IntegerField(required=False)
    date = serializers.DateField()
