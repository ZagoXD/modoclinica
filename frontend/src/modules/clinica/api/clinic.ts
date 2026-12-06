"use client";

import { api, type ApiSchema, type Unit, useResource } from "@/shared/api";
import type { Calendar } from "../model/schedule";
import type { Settings } from "../model/types";

export function useClinicSettings() {
  return useResource<Settings>("/clinic/settings");
}

export function saveSettings(input: ApiSchema<"ClinicSettingsInput">) {
  return api("/clinic/settings", "PUT", input);
}

export function useUnitCalendar(unit: string) {
  return useResource<Calendar>(unit + "/hours");
}

export function saveHours(
  unit: string,
  weekday: string,
  input: ApiSchema<"HoursInput">,
) {
  return api(unit + "/hours/" + weekday, "PUT", input);
}

export function saveException(
  unit: string,
  day: string,
  input: ApiSchema<"HoursInput">,
) {
  return api(unit + "/exceptions/" + day, "PUT", input);
}

export function deleteException(unit: string, day: string) {
  return api(unit + "/exceptions/" + day, "DELETE");
}

export function useUnits() {
  return useResource<Unit[]>("/units");
}

export function createUnit(input: ApiSchema<"UnitInput">) {
  return api<{ id: string }>("/units", "POST", input);
}

export function updateUnit(id: string, input: ApiSchema<"UnitInput">) {
  return api("/units/" + id, "PUT", input);
}

export function saveUnitWeek(unit: string, input: ApiSchema<"UnitWeekInput">) {
  return api(unit + "/hours", "PUT", input);
}

export function useUnitDentists(unit: string) {
  return useResource<ApiSchema<"UnitDentist">[]>(unit + "/dentists");
}

export function saveDentistWeek(
  dentist: string,
  unit: string,
  input: ApiSchema<"DentistWeekInput">,
) {
  return api(`/dentists/${dentist}/units/${unit}/hours`, "PUT", input);
}

export function assignDentist(
  unit: string,
  dentist: string,
  input: ApiSchema<"AssignmentInput">,
) {
  return api(`/dentists/${dentist}/units/${unit}`, "PUT", input);
}
