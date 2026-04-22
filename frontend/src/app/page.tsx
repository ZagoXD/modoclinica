"use client";

import { FormEvent, useDeferredValue, useEffect, useMemo, useState, useTransition } from "react";

import { apiPatch, apiPost, AppData, Appointment, fetchAppData, fetchAvailability, login } from "@/lib/api";
import { toIso, toLocalInput } from "@/lib/utils";
import { AgendaPanel } from "@/components/organisms/agenda-panel";
import { CadastrosPanel } from "@/components/organisms/cadastros-panel";
import { CatalogoPanel } from "@/components/organisms/catalogo-panel";
import { ConfigPanel } from "@/components/organisms/config-panel";
import { DashboardHeader } from "@/components/organisms/dashboard-header";
import { DashboardSidebar } from "@/components/organisms/dashboard-sidebar";
import { LoginScreen } from "@/components/organisms/login-screen";
import { OverviewPanel } from "@/components/organisms/overview-panel";

type ViewKey = "overview" | "agenda" | "cadastros" | "catalogo" | "config";

export default function Home() {
  const today = new Date().toISOString().slice(0, 10);
  const [activeView, setActiveView] = useState<ViewKey>("overview");
  const [token, setToken] = useState(() => {
    if (typeof window === "undefined") return "";
    return window.localStorage.getItem("odonto-access-token") ?? "";
  });
  const [refreshToken, setRefreshToken] = useState(() => {
    if (typeof window === "undefined") return "";
    return window.localStorage.getItem("odonto-refresh-token") ?? "";
  });
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [availability, setAvailability] = useState<{ start: string; end: string; label: string }[]>([]);
  const [appointmentDayFilter, setAppointmentDayFilter] = useState(today);
  const [patientQuery, setPatientQuery] = useState("");
  const deferredPatientQuery = useDeferredValue(patientQuery);
  const [isPending, startTransition] = useTransition();

  const [loginForm, setLoginForm] = useState({ email: "admin@sorrisoprime.com", password: "Admin123!" });
  const [unitForm, setUnitForm] = useState({
    name: "",
    code: "",
    phone: "",
    address_line_1: "",
    city: "",
    state: "SP",
    zipcode: "",
  });
  const [hourForm, setHourForm] = useState({ unit: "", weekday: "0", open_time: "08:00", close_time: "18:00" });
  const [specialtyForm, setSpecialtyForm] = useState({ name: "" });
  const [professionalForm, setProfessionalForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    license_number: "",
    specialty_ids: [] as number[],
  });
  const [assignmentForm, setAssignmentForm] = useState({ professional: "", unit: "", room_name: "" });
  const [scheduleForm, setScheduleForm] = useState({
    professional: "",
    unit: "",
    weekday: "0",
    start_time: "08:00",
    end_time: "17:00",
    slot_minutes: "30",
  });
  const [providerForm, setProviderForm] = useState({ name: "" });
  const [planForm, setPlanForm] = useState({ provider: "", name: "", code: "" });
  const [patientForm, setPatientForm] = useState({
    full_name: "",
    cpf: "",
    phone: "",
    whatsapp: "",
    email: "",
    insurance_plan: "",
  });
  const [responsibleForm, setResponsibleForm] = useState({ patient: "", full_name: "", relation: "", phone: "" });
  const [noteForm, setNoteForm] = useState({ patient: "", body: "" });
  const [procedureForm, setProcedureForm] = useState({
    name: "",
    code: "",
    specialty: "",
    duration_minutes: "30",
    base_price: "0",
    pre_consultation_instructions: "",
  });
  const [eligibilityForm, setEligibilityForm] = useState({ procedure: "", professional: "" });
  const [priceTableForm, setPriceTableForm] = useState({
    name: "",
    scope_type: "tenant",
    unit: "",
    professional: "",
    insurance_plan: "",
  });
  const [procedurePriceForm, setProcedurePriceForm] = useState({
    price_table: "",
    procedure: "",
    price: "0",
    duration_minutes: "",
  });
  const [appointmentForm, setAppointmentForm] = useState({
    unit: "",
    professional: "",
    patient: "",
    procedure: "",
    date: today,
    time: "09:00",
    notes: "",
  });
  const [userForm, setUserForm] = useState({
    email: "",
    username: "",
    first_name: "",
    last_name: "",
    phone: "",
    role: "",
    unit: "",
    password: "ChangeMe123!",
  });
  const [settingsForm, setSettingsForm] = useState({
    public_description: "",
    booking_instructions: "",
    cancellation_policy: "",
    address_line_1: "",
    city: "",
    state: "",
    zipcode: "",
    appointment_slot_minutes: "30",
    default_buffer_before: "0",
    default_buffer_after: "0",
  });

  const filteredPatients = useMemo(() => {
    if (!data) return [];
    const query = deferredPatientQuery.trim().toLowerCase();
    if (!query) return data.patients;
    return data.patients.filter((patient) =>
      [patient.full_name, patient.cpf ?? "", patient.phone ?? "", patient.email].join(" ").toLowerCase().includes(query),
    );
  }, [data, deferredPatientQuery]);

  async function loadDashboard(currentToken: string, currentDay: string) {
    const payload = await fetchAppData(currentToken, currentDay);
    setData(payload);
    setSettingsForm({
      public_description: payload.settings.public_description ?? "",
      booking_instructions: payload.settings.booking_instructions ?? "",
      cancellation_policy: payload.settings.cancellation_policy ?? "",
      address_line_1: payload.settings.address_line_1 ?? "",
      city: payload.settings.city ?? "",
      state: payload.settings.state ?? "",
      zipcode: payload.settings.zipcode ?? "",
      appointment_slot_minutes: String(payload.settings.appointment_slot_minutes ?? 30),
      default_buffer_before: String(payload.settings.default_buffer_before ?? 0),
      default_buffer_after: String(payload.settings.default_buffer_after ?? 0),
    });
  }

  useEffect(() => {
    if (!token) return;
    startTransition(() => {
      loadDashboard(token, appointmentDayFilter).catch((loadError) => {
        setError(loadError instanceof Error ? loadError.message : "Falha ao carregar painel.");
        window.localStorage.removeItem("odonto-access-token");
        window.localStorage.removeItem("odonto-refresh-token");
        setToken("");
        setRefreshToken("");
      });
    });
  }, [appointmentDayFilter, token]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      const response = await login(loginForm.email, loginForm.password);
      setToken(response.access);
      setRefreshToken(response.refresh);
      window.localStorage.setItem("odonto-access-token", response.access);
      window.localStorage.setItem("odonto-refresh-token", response.refresh);
      await loadDashboard(response.access, appointmentDayFilter);
      setSuccess("Painel carregado com sucesso.");
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "Falha ao autenticar.");
    }
  }

  function logout() {
    window.localStorage.removeItem("odonto-access-token");
    window.localStorage.removeItem("odonto-refresh-token");
    setToken("");
    setRefreshToken("");
    setData(null);
    setAvailability([]);
    setSuccess("Sessao encerrada.");
  }

  async function submitAction(fn: () => Promise<void>) {
    setError("");
    setSuccess("");
    try {
      await fn();
      if (token) {
        await loadDashboard(token, appointmentDayFilter);
      }
      setSuccess("Alteracao salva com sucesso.");
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Falha ao executar acao.");
    }
  }

  const appointmentActions = {
    onConfirm: (appointment: Appointment) =>
      submitAction(async () => {
        await apiPost(`/appointments/${appointment.id}/confirm/`, {}, token);
      }),
    onStatus: (appointment: Appointment, status: string) =>
      submitAction(async () => {
        await apiPost(`/appointments/${appointment.id}/set_status/`, { status }, token);
      }),
    onCancel: (appointment: Appointment) =>
      submitAction(async () => {
        const reason = window.prompt("Motivo do cancelamento:", appointment.cancellation_reason || "") ?? "";
        await apiPost(`/appointments/${appointment.id}/cancel/`, { reason }, token);
      }),
    onReschedule: (appointment: Appointment) =>
      submitAction(async () => {
        const nextDateTime = window.prompt("Novo horario (YYYY-MM-DDTHH:mm)", toLocalInput(appointment.scheduled_start));
        if (!nextDateTime) return;
        await apiPost(
          `/appointments/${appointment.id}/reschedule/`,
          { scheduled_start: new Date(nextDateTime).toISOString() },
          token,
        );
      }),
  };

  if (!token || !data) {
    return (
      <LoginScreen
        loginForm={loginForm}
        setLoginForm={setLoginForm}
        handleLogin={handleLogin}
        error={error}
        success={success}
      />
    );
  }

  const currentTenant = data.summary.tenant;
  const activeAppointments = data.appointments;
  const canManageUsers = data.me.permissions.includes("manage_users");
  const canManageTenant = data.me.permissions.includes("manage_tenant");

  return (
    <main className="min-h-screen px-4 py-4 md:px-6 md:py-6">
      <div className="mx-auto flex max-w-[1600px] gap-4 xl:gap-6">
        <DashboardSidebar
          currentTenant={currentTenant}
          currentUser={data.me}
          notifications={data.notifications}
          activeView={activeView}
          setActiveView={setActiveView}
          logout={logout}
        />

        <div className="flex-1 space-y-6">
          <DashboardHeader
            error={error}
            success={success}
            refreshToken={refreshToken}
            onRefresh={() => loadDashboard(token, appointmentDayFilter)}
            onLogout={logout}
          />

          {activeView === "overview" ? (
            <OverviewPanel
              data={data}
              appointmentDayFilter={appointmentDayFilter}
              setAppointmentDayFilter={setAppointmentDayFilter}
              activeAppointments={activeAppointments}
              {...appointmentActions}
            />
          ) : null}

          {activeView === "agenda" ? (
            <AgendaPanel
              data={data}
              appointmentForm={appointmentForm}
              setAppointmentForm={setAppointmentForm}
              availability={availability}
              onFetchAvailability={() =>
                submitAction(async () => {
                  const slots = await fetchAvailability(
                    token,
                    Number(appointmentForm.professional),
                    Number(appointmentForm.unit),
                    Number(appointmentForm.procedure),
                    appointmentForm.date,
                  );
                  setAvailability(slots);
                  setSuccess("Horarios carregados.");
                })
              }
              onCreateAppointment={() =>
                submitAction(async () => {
                  await apiPost(
                    "/appointments/",
                    {
                      unit: Number(appointmentForm.unit),
                      professional: Number(appointmentForm.professional),
                      patient: Number(appointmentForm.patient),
                      procedure: Number(appointmentForm.procedure),
                      scheduled_start: toIso(appointmentForm.date, appointmentForm.time),
                      notes: appointmentForm.notes,
                      source: "manual",
                    },
                    token,
                  );
                })
              }
              activeAppointments={activeAppointments}
              {...appointmentActions}
            />
          ) : null}

          {activeView === "cadastros" ? (
            <CadastrosPanel
              data={data}
              filteredPatients={filteredPatients}
              patientQuery={patientQuery}
              setPatientQuery={setPatientQuery}
              patientForm={patientForm}
              setPatientForm={setPatientForm}
              responsibleForm={responsibleForm}
              setResponsibleForm={setResponsibleForm}
              noteForm={noteForm}
              setNoteForm={setNoteForm}
              specialtyForm={specialtyForm}
              setSpecialtyForm={setSpecialtyForm}
              professionalForm={professionalForm}
              setProfessionalForm={setProfessionalForm}
              assignmentForm={assignmentForm}
              setAssignmentForm={setAssignmentForm}
              scheduleForm={scheduleForm}
              setScheduleForm={setScheduleForm}
              userForm={userForm}
              setUserForm={setUserForm}
              onCreatePatient={() =>
                submitAction(async () => {
                  await apiPost(
                    "/patients/",
                    {
                      ...patientForm,
                      insurance_plan: patientForm.insurance_plan ? Number(patientForm.insurance_plan) : null,
                    },
                    token,
                  );
                  setPatientForm({ full_name: "", cpf: "", phone: "", whatsapp: "", email: "", insurance_plan: "" });
                })
              }
              onCreateResponsibleParty={() =>
                submitAction(async () => {
                  await apiPost(
                    "/responsible-parties/",
                    {
                      patient: Number(responsibleForm.patient),
                      full_name: responsibleForm.full_name,
                      relation: responsibleForm.relation,
                      phone: responsibleForm.phone,
                    },
                    token,
                  );
                  setResponsibleForm({ patient: "", full_name: "", relation: "", phone: "" });
                })
              }
              onCreatePatientNote={() =>
                submitAction(async () => {
                  await apiPost("/patient-notes/", { patient: Number(noteForm.patient), body: noteForm.body }, token);
                  setNoteForm({ patient: "", body: "" });
                })
              }
              onCreateSpecialty={() =>
                submitAction(async () => {
                  await apiPost("/specialties/", { name: specialtyForm.name }, token);
                  setSpecialtyForm({ name: "" });
                })
              }
              onCreateProfessional={() =>
                submitAction(async () => {
                  await apiPost("/professionals/", professionalForm, token);
                  setProfessionalForm({
                    first_name: "",
                    last_name: "",
                    email: "",
                    phone: "",
                    license_number: "",
                    specialty_ids: [],
                  });
                })
              }
              onCreateAssignment={() =>
                submitAction(async () => {
                  await apiPost(
                    "/professional-assignments/",
                    {
                      professional: Number(assignmentForm.professional),
                      unit: Number(assignmentForm.unit),
                      room_name: assignmentForm.room_name,
                    },
                    token,
                  );
                  setAssignmentForm({ professional: "", unit: "", room_name: "" });
                })
              }
              onCreateSchedule={() =>
                submitAction(async () => {
                  await apiPost(
                    "/professional-schedules/",
                    {
                      professional: Number(scheduleForm.professional),
                      unit: Number(scheduleForm.unit),
                      weekday: Number(scheduleForm.weekday),
                      start_time: scheduleForm.start_time,
                      end_time: scheduleForm.end_time,
                      slot_minutes: Number(scheduleForm.slot_minutes),
                      is_available: true,
                    },
                    token,
                  );
                  setScheduleForm({
                    professional: "",
                    unit: "",
                    weekday: "0",
                    start_time: "08:00",
                    end_time: "17:00",
                    slot_minutes: "30",
                  });
                })
              }
              onCreateUser={() =>
                submitAction(async () => {
                  await apiPost(
                    "/users/",
                    {
                      ...userForm,
                      role: Number(userForm.role),
                      unit: userForm.unit ? Number(userForm.unit) : null,
                    },
                    token,
                  );
                  setUserForm({
                    email: "",
                    username: "",
                    first_name: "",
                    last_name: "",
                    phone: "",
                    role: "",
                    unit: "",
                    password: "ChangeMe123!",
                  });
                })
              }
              canManageUsers={canManageUsers}
            />
          ) : null}

          {activeView === "catalogo" ? (
            <CatalogoPanel
              data={data}
              unitForm={unitForm}
              setUnitForm={setUnitForm}
              hourForm={hourForm}
              setHourForm={setHourForm}
              providerForm={providerForm}
              setProviderForm={setProviderForm}
              planForm={planForm}
              setPlanForm={setPlanForm}
              procedureForm={procedureForm}
              setProcedureForm={setProcedureForm}
              eligibilityForm={eligibilityForm}
              setEligibilityForm={setEligibilityForm}
              priceTableForm={priceTableForm}
              setPriceTableForm={setPriceTableForm}
              procedurePriceForm={procedurePriceForm}
              setProcedurePriceForm={setProcedurePriceForm}
              onCreateUnit={() =>
                submitAction(async () => {
                  await apiPost("/units/", unitForm, token);
                  setUnitForm({ name: "", code: "", phone: "", address_line_1: "", city: "", state: "SP", zipcode: "" });
                })
              }
              onCreateHour={() =>
                submitAction(async () => {
                  await apiPost(
                    "/unit-hours/",
                    {
                      unit: Number(hourForm.unit),
                      weekday: Number(hourForm.weekday),
                      open_time: hourForm.open_time,
                      close_time: hourForm.close_time,
                      is_closed: false,
                    },
                    token,
                  );
                })
              }
              onCreateProvider={() =>
                submitAction(async () => {
                  await apiPost("/insurance-providers/", providerForm, token);
                  setProviderForm({ name: "" });
                })
              }
              onCreatePlan={() =>
                submitAction(async () => {
                  await apiPost(
                    "/insurance-plans/",
                    { provider: Number(planForm.provider), name: planForm.name, code: planForm.code },
                    token,
                  );
                  setPlanForm({ provider: "", name: "", code: "" });
                })
              }
              onCreateProcedure={() =>
                submitAction(async () => {
                  await apiPost(
                    "/procedures/",
                    {
                      ...procedureForm,
                      specialty: procedureForm.specialty ? Number(procedureForm.specialty) : null,
                      duration_minutes: Number(procedureForm.duration_minutes),
                    },
                    token,
                  );
                  setProcedureForm({
                    name: "",
                    code: "",
                    specialty: "",
                    duration_minutes: "30",
                    base_price: "0",
                    pre_consultation_instructions: "",
                  });
                })
              }
              onCreateEligibility={() =>
                submitAction(async () => {
                  await apiPost(
                    "/procedure-eligibilities/",
                    {
                      procedure: Number(eligibilityForm.procedure),
                      professional: Number(eligibilityForm.professional),
                    },
                    token,
                  );
                  setEligibilityForm({ procedure: "", professional: "" });
                })
              }
              onCreatePriceTable={() =>
                submitAction(async () => {
                  await apiPost(
                    "/price-tables/",
                    {
                      name: priceTableForm.name,
                      scope_type: priceTableForm.scope_type,
                      unit: priceTableForm.unit ? Number(priceTableForm.unit) : null,
                      professional: priceTableForm.professional ? Number(priceTableForm.professional) : null,
                      insurance_plan: priceTableForm.insurance_plan ? Number(priceTableForm.insurance_plan) : null,
                    },
                    token,
                  );
                })
              }
              onCreateProcedurePrice={() =>
                submitAction(async () => {
                  await apiPost(
                    "/procedure-prices/",
                    {
                      price_table: Number(procedurePriceForm.price_table),
                      procedure: Number(procedurePriceForm.procedure),
                      price: procedurePriceForm.price,
                      duration_minutes: procedurePriceForm.duration_minutes ? Number(procedurePriceForm.duration_minutes) : null,
                    },
                    token,
                  );
                })
              }
            />
          ) : null}

          {activeView === "config" ? (
            <ConfigPanel
              data={data}
              settingsForm={settingsForm}
              setSettingsForm={setSettingsForm}
              canManageTenant={canManageTenant}
              onUpdateSettings={() =>
                submitAction(async () => {
                  await apiPatch(
                    "/tenant/settings/",
                    {
                      ...settingsForm,
                      appointment_slot_minutes: Number(settingsForm.appointment_slot_minutes),
                      default_buffer_before: Number(settingsForm.default_buffer_before),
                      default_buffer_after: Number(settingsForm.default_buffer_after),
                    },
                    token,
                  );
                })
              }
            />
          ) : null}

          {isPending ? <p className="text-sm text-[var(--muted)]">Atualizando painel...</p> : null}
        </div>
      </div>
    </main>
  );
}
