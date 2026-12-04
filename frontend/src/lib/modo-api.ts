export type Id = string;
export type Role = "admin" | "reception" | "dentist" | "operator";
export type Actor = {
  id: Id;
  role: Role;
  clinicId: Id | null;
  dentistId: Id | null;
  notesAccess: boolean;
};
export type Entity = { id: Id; name: string; active?: boolean; state?: string };
export type Plan = {
  code: string;
  name: string;
  monthlyBrl: number;
  dentists: number;
  units: number;
  logins: number;
};
export type Billing = {
  code: string;
  daysOverdue: number;
  canOperate: boolean;
  showNotice: boolean;
};
export type Dashboard = {
  clinic: string;
  timeZone: string;
  billing: Billing;
  metrics: {
    patients: number;
    dentists: number;
    procedures: number;
    today: number;
    pending: number;
  };
  setup: {
    units: boolean;
    unitHours: boolean;
    dentists: boolean;
    procedures: boolean;
  } | null;
  appointments: {
    id: Id;
    patient: string;
    dentist: string;
    unit: string;
    start: string;
    status: string;
  }[];
};
export type Slot = { start: string; end: string };
export type Quote = {
  key: string;
  amount: number;
  duration: number;
  source: string;
  planName: string | null;
  tableName: string | null;
};
export type VisitContext = {
  patientId: Id;
  dentistId: Id;
  unitId: Id;
  procedureId: Id;
  mode: string;
};
export type Visit = VisitContext &
  Slot & {
    id: Id;
    patientName: string;
    dentistName: string;
    procedureName: string;
    unitName: string;
    amount: number;
    status: string;
    source: string;
    notes: string | null;
  };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly details: {
      title?: string;
      code?: string;
      alternatives?: Slot[];
      quote?: Quote;
      patientId?: Id;
    },
  ) {
    super(details.title ?? "Não foi possível concluir a operação.");
  }
}

export async function api<T>(
  route: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api/v1" + route, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(method === "GET" ? {} : { "X-Odonto-Request": "1" }),
    },
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  const data =
    response.status === 204
      ? undefined
      : await response.json().catch(() => undefined);
  if (!response.ok) throw new ApiError(response.status, data ?? {});
  return data as T;
}
export const money = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    value,
  );
export function dayAt(zone: string, date = new Date()) {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: zone,
  }).formatToParts(date);
  const part = (name: Intl.DateTimeFormatPartTypes) =>
    parts.find(({ type }) => type === name)?.value;
  return [part("year"), part("month"), part("day")].join("-");
}
export const dateTime = (value: string, zone: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: zone,
  }).format(new Date(value));
export const statuses: Record<string, string> = {
  scheduled: "Agendada",
  confirmed: "Confirmada",
  completed: "Concluída",
  cancelled: "Cancelada",
  absent: "Falta",
  active: "Ativo",
  grace: "Em carência",
  suspended: "Suspenso",
  draft: "Rascunho",
  inactive: "Inativo",
};

export function instantAt(value: string, zone: string) {
  const target = Date.parse(
    value + (value.length === 10 ? "T00:00:00Z" : ":00Z"),
  );
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  let instant = target;
  for (let index = 0; index < 3; index++) {
    const parts = formatter.formatToParts(instant);
    const part = (key: Intl.DateTimeFormatPartTypes) =>
      Number(parts.find(({ type }) => type === key)?.value);
    const wallTime = Date.UTC(
      part("year"),
      part("month") - 1,
      part("day"),
      part("hour"),
      part("minute"),
    );
    if (wallTime === target) return new Date(instant).toISOString();
    instant += target - wallTime;
  }
  throw new Error("O horário informado não existe no fuso da clínica.");
}
