"use client";

import type { Patient } from "@/modules/pacientes";
import {
  api,
  type ApiSchema,
  type Entity,
  useResource,
  type Visit,
} from "@/shared/api";
import {
  type Availability,
  schedulePeriod,
  visitQuery,
} from "../model/schedule";

export function useAgenda(
  day: string,
  zone: string,
  dentist: string,
  unit: string,
  status: string,
) {
  return useResource<Visit[]>(visitQuery(day, zone, dentist, unit, status));
}

export function useAgendaReferences(canBook: boolean) {
  return {
    dentists: useResource<Entity[]>("/dentists"),
    units: useResource<Entity[]>("/units"),
    procedures: useResource<Entity[]>(canBook ? "/procedures" : null),
  };
}

export function useBookingPatients(dentist: string, search: string) {
  const filter = { dentistId: dentist, state: "active" };
  const path = search
    ? "/patients/search"
    : "/patients?" + new URLSearchParams(filter);
  return useResource<Patient[]>(
    dentist ? path : null,
    search ? { ...filter, search } : undefined,
  );
}

export function checkAvailability(input: ApiSchema<"AvailabilityInput">) {
  return api<Availability>("/availability", "POST", input);
}

export function saveVisit(
  id: string | undefined,
  input: ApiSchema<"BookInput">,
) {
  return api<Visit>(
    id ? "/appointments/" + id : "/appointments",
    id ? "PUT" : "POST",
    input,
  );
}

export function useVisitHistory(id: string) {
  return useResource<ApiSchema<"AppointmentHistory">[]>(
    `/appointments/${id}/history`,
  );
}

export function applyVisitAction(
  id: string,
  input: ApiSchema<"AppointmentStateInput">,
) {
  return api<Visit>(`/appointments/${id}/status`, "POST", input);
}

export function useScheduleBlocks(
  dentistId: string,
  day: string,
  zone: string,
) {
  return useResource<ApiSchema<"ScheduleBlock">[]>(
    dentistId
      ? "/schedule-blocks?" +
          new URLSearchParams({ dentistId, ...schedulePeriod(day, zone) })
      : null,
  );
}

export function addBlock(input: ApiSchema<"BlockInput">) {
  return api("/schedule-blocks", "POST", input);
}

export function removeBlock(id: string) {
  return api("/schedule-blocks/" + id, "DELETE");
}
