"use client";

import { api, type ApiSchema, useResource } from "@/shared/api";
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
