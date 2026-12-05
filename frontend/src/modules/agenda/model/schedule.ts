import type { ApiSchema, Visit, VisitContext } from "@/shared/api";
import { choices, type Option } from "@/shared/forms";
import { instantAt } from "@/shared/lib";

export function followingDay(day: string) {
  return shiftDay(day, 1);
}

export function shiftDay(day: string, offset: number) {
  const next = new Date(day + "T00:00:00Z");
  next.setUTCDate(next.getUTCDate() + offset);
  return next.toISOString().slice(0, 10);
}

export function weekOf(day: string) {
  const weekday = new Date(day + "T00:00:00Z").getUTCDay();
  const mondayOffset = (weekday + 6) % 7;
  return Array.from({ length: 7 }, (_, index) =>
    shiftDay(day, index - mondayOffset),
  );
}

export const modes = choices({ private: "Particular", insurance: "Convênio" });
export const origins = choices({
  manual: "Manual",
  phone: "Telefone",
  in_person: "Presencial",
  whatsapp: "WhatsApp",
});
export type VisitDraft = {
  context: VisitContext;
  source: string;
  notes: string | null;
};
export type Availability = ApiSchema<"AvailabilityView">;

export const transitions: Record<string, Option[]> = {
  scheduled: [
    { value: "confirm", label: "Confirmar" },
    { value: "cancel", label: "Cancelar" },
    { value: "complete", label: "Concluir" },
    { value: "absent", label: "Marcar falta" },
  ],
  confirmed: [
    { value: "cancel", label: "Cancelar" },
    { value: "complete", label: "Concluir" },
    { value: "absent", label: "Marcar falta" },
  ],
  cancelled: [{ value: "restore", label: "Corrigir e restaurar" }],
  completed: [{ value: "restore", label: "Corrigir e restaurar" }],
  absent: [{ value: "restore", label: "Corrigir e restaurar" }],
};

export function schedulePeriod(day: string, zone: string) {
  return {
    from: instantAt(day, zone),
    until: instantAt(followingDay(day), zone),
  };
}

export function visitQuery(
  day: string,
  zone: string,
  dentist: string,
  unit: string,
  status: string,
) {
  const query = new URLSearchParams(schedulePeriod(day, zone));
  if (dentist) query.set("dentistId", dentist);
  if (unit) query.set("unitId", unit);
  if (status) query.set("status", status);
  return "/appointments?" + query;
}

export function visitActions(
  visit: Visit,
  canBook: boolean,
  isAdmin: boolean,
  now: number,
) {
  return (transitions[visit.status] ?? []).filter(
    ({ value }) =>
      (canBook || ["complete", "absent"].includes(value)) &&
      (value !== "restore" || isAdmin) &&
      (!["complete", "absent"].includes(value) ||
        Date.parse(visit.start) <= now),
  );
}

export function bookingSource(value: string) {
  return origins.find((option) => option.value === value)?.label ?? value;
}
