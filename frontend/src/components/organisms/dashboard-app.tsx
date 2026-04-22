"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { apiDelete, apiPatch, apiPost, AppData, Appointment, fetchAppData, fetchAppointments, fetchAvailability } from "@/lib/api";
import { toLocalInput } from "@/lib/utils";
import { AgendaPanel } from "@/components/organisms/agenda-panel";
import { CadastrosPanel } from "@/components/organisms/cadastros-panel";
import { CatalogoPanel } from "@/components/organisms/catalogo-panel";
import { ConfigPanel } from "@/components/organisms/config-panel";
import { DashboardHeader } from "@/components/organisms/dashboard-header";
import { DashboardSidebar } from "@/components/organisms/dashboard-sidebar";
import { OverviewPanel } from "@/components/organisms/overview-panel";

export type DashboardRouteKey = "painel" | "agenda" | "cadastros" | "catalogo" | "configuracoes";

export function DashboardApp({ routeKey }: { routeKey: DashboardRouteKey }) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);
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
  const [appointmentDayFilter, setAppointmentDayFilter] = useState(today);
  const [agendaAppointments, setAgendaAppointments] = useState<Appointment[]>([]);
  const [agendaLoading, setAgendaLoading] = useState(false);
  const [agendaRange, setAgendaRange] = useState<{ start: string; end: string } | null>(null);
  const agendaAbortControllerRef = useRef<AbortController | null>(null);
  const agendaLoadedRangeKeyRef = useRef<string | null>(null);
  const agendaPendingRangeKeyRef = useRef<string | null>(null);
  const [patientQuery, setPatientQuery] = useState("");
  const deferredPatientQuery = useDeferredValue(patientQuery);
  const [isPending, startTransition] = useTransition();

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

  async function loadAgendaAppointments(
    currentToken: string,
    start: string,
    end: string,
    { force = false }: { force?: boolean } = {},
  ) {
    const rangeKey = `${start}|${end}`;
    if (!force && (agendaLoadedRangeKeyRef.current === rangeKey || agendaPendingRangeKeyRef.current === rangeKey)) {
      return;
    }

    agendaAbortControllerRef.current?.abort();
    const controller = new AbortController();
    agendaAbortControllerRef.current = controller;
    agendaPendingRangeKeyRef.current = rangeKey;
    setAgendaLoading(true);

    try {
      const payload = await fetchAppointments(currentToken, { start, end }, { signal: controller.signal });
      setAgendaAppointments(payload);
      setAgendaRange({ start, end });
      agendaLoadedRangeKeyRef.current = rangeKey;
    } catch (loadError) {
      if (loadError instanceof DOMException && loadError.name === "AbortError") {
        return;
      }
      throw loadError;
    } finally {
      if (agendaAbortControllerRef.current === controller) {
        agendaAbortControllerRef.current = null;
        agendaPendingRangeKeyRef.current = null;
        setAgendaLoading(false);
      }
    }
  }

  async function refreshAllData(currentToken: string) {
    await loadDashboard(currentToken, appointmentDayFilter);
    if (agendaRange) {
      await loadAgendaAppointments(currentToken, agendaRange.start, agendaRange.end, { force: true });
    }
  }

  useEffect(() => {
    if (!token) {
      router.replace("/login");
      return;
    }

    startTransition(() => {
      loadDashboard(token, appointmentDayFilter).catch((loadError) => {
        setError(loadError instanceof Error ? loadError.message : "Falha ao carregar o painel.");
        window.localStorage.removeItem("odonto-access-token");
        window.localStorage.removeItem("odonto-refresh-token");
        router.replace("/login");
      });
    });
  }, [appointmentDayFilter, router, token]);

  useEffect(() => {
    return () => {
      agendaAbortControllerRef.current?.abort();
    };
  }, []);

  function logout() {
    agendaAbortControllerRef.current?.abort();
    agendaAbortControllerRef.current = null;
    agendaLoadedRangeKeyRef.current = null;
    agendaPendingRangeKeyRef.current = null;
    window.localStorage.removeItem("odonto-access-token");
    window.localStorage.removeItem("odonto-refresh-token");
    setToken("");
    setRefreshToken("");
    setData(null);
    setAgendaAppointments([]);
    setAgendaRange(null);
    router.push("/login");
  }

  async function submitAction(fn: () => Promise<void>) {
    setError("");
    setSuccess("");
    try {
      await fn();
      if (token) {
        await refreshAllData(token);
      }
      setSuccess("Alteração salva com sucesso.");
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Falha ao executar a ação.");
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
        const nextDateTime = window.prompt("Novo horário (AAAA-MM-DDTHH:mm)", toLocalInput(appointment.scheduled_start));
        if (!nextDateTime) return;
        await apiPost(
          `/appointments/${appointment.id}/reschedule/`,
          { scheduled_start: new Date(nextDateTime).toISOString() },
          token,
        );
      }),
  };

  if (!data) {
    return (
      <main className="min-h-screen px-6 py-10">
        <section className="mx-auto max-w-5xl rounded-[32px] border border-white/50 bg-[rgba(255,252,247,0.9)] p-8 shadow-[var(--shadow)] backdrop-blur">
          <h1 className="font-[var(--font-serif)] text-3xl text-[var(--foreground)]">Carregando o painel da clínica...</h1>
          {error ? <p className="mt-4 text-sm text-rose-700">{error}</p> : null}
        </section>
      </main>
    );
  }

  const canManageUsers = data.me.permissions.includes("manage_users");
  const canManageTenant = data.me.permissions.includes("manage_tenant");
  const activeAppointments = data.appointments;

  return (
    <main className="min-h-screen px-4 py-4 md:px-6 md:py-6">
      <div className="mx-auto flex max-w-[1600px] gap-4 xl:gap-6">
        <DashboardSidebar
          currentTenant={data.summary.tenant}
          currentUser={data.me}
          notifications={data.notifications}
          activeRoute={routeKey}
          logout={logout}
        />

        <div className="flex-1 space-y-6">
          <DashboardHeader
            error={error}
            success={success}
            refreshToken={refreshToken}
            onRefresh={() => refreshAllData(token)}
            onLogout={logout}
          />

          {routeKey === "painel" ? (
            <OverviewPanel
              data={data}
              appointmentDayFilter={appointmentDayFilter}
              setAppointmentDayFilter={setAppointmentDayFilter}
              activeAppointments={activeAppointments}
              {...appointmentActions}
            />
          ) : null}

          {routeKey === "agenda" ? (
            <AgendaPanel
              data={data}
              appointments={agendaAppointments}
              loadingAppointments={agendaLoading}
              onLoadAppointments={(start, end) => loadAgendaAppointments(token, start, end)}
              onFetchAvailability={(payload) =>
                fetchAvailability(token, payload.professional, payload.unit, payload.procedure, payload.date)
              }
              onCreateAppointment={(payload) =>
                submitAction(async () => {
                  await apiPost("/appointments/", payload, token);
                })
              }
              onUpdateAppointment={(appointmentId, payload) =>
                submitAction(async () => {
                  await apiPatch(`/appointments/${appointmentId}/`, payload, token);
                })
              }
              onDeleteAppointment={(appointment) =>
                submitAction(async () => {
                  await apiDelete(`/appointments/${appointment.id}/`, token);
                })
              }
              onConfirm={appointmentActions.onConfirm}
              onStatus={appointmentActions.onStatus}
              onCancel={appointmentActions.onCancel}
            />
          ) : null}

          {routeKey === "cadastros" ? (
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

          {routeKey === "catalogo" ? (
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

          {routeKey === "configuracoes" ? (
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
