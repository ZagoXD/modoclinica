"use client";

import {
  api,
  type ApiSchema,
  type Entity,
  type Unit,
  useResource,
} from "@/shared/api";

export function useDentistDetail(path: string) {
  return {
    detail: useResource<ApiSchema<"DentistDetail">>(path),
    units: useResource<Unit[]>("/units"),
    specialties: useResource<Entity[]>("/specialties"),
  };
}

export function saveDentist(path: string, input: ApiSchema<"DentistInput">) {
  return api(path, "PUT", input);
}

export function assignUnit(
  path: string,
  unit: string,
  input: ApiSchema<"AssignmentInput">,
) {
  return api(`${path}/units/${unit}`, "PUT", input);
}

export function saveDentistHours(
  path: string,
  unit: string,
  weekday: string,
  input: ApiSchema<"DentistHoursInput">,
) {
  return api(`${path}/units/${unit}/hours/${weekday}`, "PUT", input);
}

export function saveDentistWeek(
  path: string,
  unit: string,
  input: ApiSchema<"DentistWeekInput">,
) {
  return api(`${path}/units/${unit}/hours`, "PUT", input);
}

export function inviteDentist(path: string) {
  return api(path + "/invite", "POST");
}
