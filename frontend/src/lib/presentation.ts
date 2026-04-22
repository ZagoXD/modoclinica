import { Role } from "@/lib/api";

export const APPOINTMENT_HISTORY_DAYS = 30;

const appointmentStatusLabels: Record<string, string> = {
  scheduled: "Agendada",
  confirmed: "Confirmada",
  canceled: "Cancelada",
  completed: "Concluída",
  no_show: "Faltou",
};

const roleLabels: Record<string, string> = {
  admin: "Administrador",
  manager: "Gerente",
  receptionist: "Recepção",
  dentist: "Dentista",
};

const sourceLabels: Record<string, string> = {
  manual: "Manual",
  whatsapp: "WhatsApp",
  mcp: "MCP",
};

const scopeTypeLabels: Record<string, string> = {
  tenant: "Clínica",
  insurance: "Convênio",
  unit: "Unidade",
  professional: "Profissional",
};

export function getAppointmentStatusLabel(status: string, fallback?: string) {
  return appointmentStatusLabels[status] ?? fallback ?? status;
}

export function getRoleLabel(role?: Pick<Role, "code" | "name"> | null) {
  if (!role) return "";
  return roleLabels[role.code] ?? role.name;
}

export function getRoleNameByCode(code?: string | null, fallback?: string) {
  if (!code) return fallback ?? "";
  return roleLabels[code] ?? fallback ?? code;
}

export function getSourceLabel(source: string, fallback?: string) {
  return sourceLabels[source] ?? fallback ?? source;
}

export function getScopeTypeLabel(scopeType: string) {
  return scopeTypeLabels[scopeType] ?? scopeType;
}
