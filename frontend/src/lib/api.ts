export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api";

export type Identifiable = {
  id: number;
};

export type Tenant = Identifiable & {
  name: string;
  slug: string;
};

export type User = Identifiable & {
  email: string;
  username: string;
  first_name: string;
  last_name: string;
  phone: string;
  role_code?: string;
  role: number | null;
  role_name?: string;
  unit: number | null;
  tenant?: Tenant;
};

export type Role = Identifiable & {
  code: string;
  name: string;
};

export type Unit = Identifiable & {
  name: string;
  code: string;
  phone: string;
  address_line_1: string;
  city: string;
  state: string;
  zipcode: string;
};

export type UnitHour = Identifiable & {
  unit: number;
  weekday: number;
  open_time: string;
  close_time: string;
  is_closed: boolean;
};

export type Specialty = Identifiable & {
  name: string;
};

export type Professional = Identifiable & {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  license_number: string;
  specialties?: Specialty[];
};

export type ProfessionalAssignment = Identifiable & {
  professional: number;
  unit: number;
  room_name: string;
};

export type ProfessionalSchedule = Identifiable & {
  professional: number;
  unit: number;
  weekday: number;
  start_time: string;
  end_time: string;
  slot_minutes: number;
};

export type ScheduleBlock = Identifiable & {
  professional: number;
  unit: number | null;
  starts_at: string;
  ends_at: string;
  block_type: string;
  reason: string;
};

export type InsuranceProvider = Identifiable & {
  name: string;
};

export type InsurancePlan = Identifiable & {
  provider: number;
  provider_name?: string;
  name: string;
  code: string;
};

export type Patient = Identifiable & {
  full_name: string;
  cpf: string | null;
  phone: string | null;
  whatsapp: string;
  email: string;
  insurance_plan: number | null;
  insurance_plan_name?: string;
};

export type ResponsibleParty = Identifiable & {
  patient: number;
  full_name: string;
  relation: string;
  phone: string;
};

export type PatientNote = Identifiable & {
  patient: number;
  body: string;
  author_name?: string;
};

export type Procedure = Identifiable & {
  name: string;
  code: string;
  specialty: number | null;
  duration_minutes: number;
  base_price: string;
  pre_consultation_instructions: string;
};

export type ProcedureEligibility = Identifiable & {
  procedure: number;
  professional: number;
};

export type PriceTable = Identifiable & {
  name: string;
  scope_type: string;
  unit: number | null;
  professional: number | null;
  insurance_plan: number | null;
};

export type ProcedurePrice = Identifiable & {
  price_table: number;
  procedure: number;
  price: string;
  duration_minutes: number | null;
};

export type AppointmentHistory = Identifiable & {
  appointment: number;
  actor: number | null;
  actor_name?: string;
  event_type: string;
  from_status: string;
  to_status: string;
  notes: string;
  payload: Record<string, unknown>;
  created_at: string;
};

export type Appointment = Identifiable & {
  patient: number;
  patient_name?: string;
  professional: number;
  professional_name?: string;
  unit: number;
  unit_name?: string;
  procedure: number;
  procedure_name?: string;
  status: string;
  status_label?: string;
  scheduled_start: string;
  scheduled_end: string;
  source: string;
  source_label?: string;
  notes: string;
  cancellation_reason: string;
  confirmed_at?: string | null;
  history?: AppointmentHistory[];
};

export type Notification = Identifiable & {
  title: string;
  body: string;
  type: string;
  read_at: string | null;
};

export type TenantSettings = {
  public_description: string;
  booking_instructions: string;
  cancellation_policy: string;
  address_line_1: string;
  city: string;
  state: string;
  zipcode: string;
  appointment_slot_minutes: number;
  default_buffer_before: number;
  default_buffer_after: number;
};

export type DashboardSummary = {
  tenant: Tenant;
  metrics: {
    patients: number;
    professionals: number;
    procedures: number;
    appointments_today: number;
    pending_confirmations: number;
  };
  today_appointments: Appointment[];
};

export type AppData = {
  summary: DashboardSummary;
  me: User & { permissions: string[]; tenant: Tenant };
  roles: Role[];
  units: Unit[];
  unitHours: UnitHour[];
  specialties: Specialty[];
  professionals: Professional[];
  assignments: ProfessionalAssignment[];
  schedules: ProfessionalSchedule[];
  blocks: ScheduleBlock[];
  insuranceProviders: InsuranceProvider[];
  insurancePlans: InsurancePlan[];
  patients: Patient[];
  responsibleParties: ResponsibleParty[];
  patientNotes: PatientNote[];
  procedures: Procedure[];
  eligibilities: ProcedureEligibility[];
  priceTables: PriceTable[];
  procedurePrices: ProcedurePrice[];
  appointments: Appointment[];
  users: User[];
  notifications: Notification[];
  settings: TenantSettings;
};

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    const payload = await response.text();
    throw new Error(payload || "Falha na requisicao.");
  }

  if (response.status === 204) {
    return {} as T;
  }

  return response.json() as Promise<T>;
}

async function requestOptional<T>(
  path: string,
  fallback: T,
  token: string,
  options: RequestInit = {},
): Promise<T> {
  try {
    return await request<T>(path, options, token);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("403") || message.includes("Você não tem permissão") || message.includes("You do not have permission")) {
      return fallback;
    }
    throw error;
  }
}

export async function login(email: string, password: string) {
  return request<{
    access: string;
    refresh: string;
    user: User & { permissions: string[]; tenant: Tenant };
  }>("/auth/login/", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function fetchAppData(token: string, day: string): Promise<AppData> {
  const me = await request<User & { permissions: string[]; tenant: Tenant }>("/me/", {}, token);
  const canManageUsers = me.permissions.includes("manage_users");

  const [
    summary,
    roles,
    units,
    unitHours,
    specialties,
    professionals,
    assignments,
    schedules,
    blocks,
    insuranceProviders,
    insurancePlans,
    patients,
    responsibleParties,
    patientNotes,
    procedures,
    eligibilities,
    priceTables,
    procedurePrices,
    appointments,
    notifications,
    settings,
    users,
  ] = await Promise.all([
    request<DashboardSummary>("/dashboard/summary/", {}, token),
    request<Role[]>("/roles/", {}, token),
    request<Unit[]>("/units/", {}, token),
    request<UnitHour[]>("/unit-hours/", {}, token),
    request<Specialty[]>("/specialties/", {}, token),
    request<Professional[]>("/professionals/", {}, token),
    request<ProfessionalAssignment[]>("/professional-assignments/", {}, token),
    request<ProfessionalSchedule[]>("/professional-schedules/", {}, token),
    request<ScheduleBlock[]>("/schedule-blocks/", {}, token),
    request<InsuranceProvider[]>("/insurance-providers/", {}, token),
    request<InsurancePlan[]>("/insurance-plans/", {}, token),
    request<Patient[]>("/patients/", {}, token),
    request<ResponsibleParty[]>("/responsible-parties/", {}, token),
    request<PatientNote[]>("/patient-notes/", {}, token),
    request<Procedure[]>("/procedures/", {}, token),
    request<ProcedureEligibility[]>("/procedure-eligibilities/", {}, token),
    request<PriceTable[]>("/price-tables/", {}, token),
    request<ProcedurePrice[]>("/procedure-prices/", {}, token),
    request<Appointment[]>(`/appointments/?date=${day}`, {}, token),
    request<Notification[]>("/notifications/", {}, token),
    requestOptional<TenantSettings>(
      "/tenant/settings/",
      {
        public_description: "",
        booking_instructions: "",
        cancellation_policy: "",
        address_line_1: "",
        city: "",
        state: "",
        zipcode: "",
        appointment_slot_minutes: 30,
        default_buffer_before: 0,
        default_buffer_after: 0,
      },
      token,
    ),
    canManageUsers ? request<User[]>("/users/", {}, token) : Promise.resolve([]),
  ]);

  return {
    summary,
    me,
    roles,
    units,
    unitHours,
    specialties,
    professionals,
    assignments,
    schedules,
    blocks,
    insuranceProviders,
    insurancePlans,
    patients,
    responsibleParties,
    patientNotes,
    procedures,
    eligibilities,
    priceTables,
    procedurePrices,
    appointments,
    users,
    notifications,
    settings,
  };
}

export async function fetchAppointments(
  token: string,
  filters: {
    date?: string;
    start?: string;
    end?: string;
    professional?: number | string;
    status?: string;
  } = {},
  options: RequestInit = {},
) {
  const searchParams = new URLSearchParams();
  if (filters.date) searchParams.set("date", filters.date);
  if (filters.start) searchParams.set("start", filters.start);
  if (filters.end) searchParams.set("end", filters.end);
  if (filters.professional) searchParams.set("professional", String(filters.professional));
  if (filters.status) searchParams.set("status", filters.status);
  const query = searchParams.toString();
  return request<Appointment[]>(`/appointments/${query ? `?${query}` : ""}`, options, token);
}

export async function apiPost<T>(path: string, payload: unknown, token: string) {
  return request<T>(
    path,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    token,
  );
}

export async function apiPatch<T>(path: string, payload: unknown, token: string) {
  return request<T>(
    path,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    token,
  );
}

export async function apiDelete(path: string, token: string) {
  return request(path, { method: "DELETE" }, token);
}

export async function fetchAvailability(
  token: string,
  professional: number,
  unit: number,
  procedure: number,
  date: string,
) {
  return request<{ start: string; end: string; label: string }[]>(
    `/availability/?professional=${professional}&unit=${unit}&procedure=${procedure}&date=${date}`,
    {},
    token,
  );
}
