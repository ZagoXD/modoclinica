"use client";

import {
  api,
  type ApiSchema,
  type Entity,
  useResource,
  type Visit,
} from "@/shared/api";
import { patientHistoryQuery, patientListQuery } from "../model/queries";
import type { Patient } from "../model/types";

export function usePatientList(
  search: string,
  offset: number,
  dentist: string,
) {
  const { path, body } = patientListQuery(search, offset, dentist);
  return useResource<Patient[]>(path, body);
}

export function usePatientRecord(id: string | undefined) {
  return useResource<ApiSchema<"PatientDetail">>(id ? "/patients/" + id : null);
}

export function usePatientReferences(editable: boolean) {
  return {
    dentists: useResource<Entity[]>("/dentists"),
    plans: useResource<Entity[]>(editable ? "/insurance-plans" : null),
  };
}

export function useResponsibles(path: string) {
  return useResource<ApiSchema<"Responsible">[]>(path);
}

export function usePatientNotes(path: string) {
  return useResource<ApiSchema<"PatientNote">[]>(path);
}

export function usePatientHistory(
  patientId: string,
  day: string,
  zone: string,
) {
  return useResource<Visit[]>(patientHistoryQuery(patientId, day, zone));
}

export function savePatient(
  id: string | undefined,
  input: ApiSchema<"PatientInput">,
) {
  return api<{ id: Patient["id"]; repeatedPhone: boolean }>(
    id ? "/patients/" + id : "/patients",
    id ? "PUT" : "POST",
    input,
  );
}

export function saveResponsible(
  path: string,
  id: string | undefined,
  input: ApiSchema<"ResponsibleInput">,
) {
  return api(id ? path + "/" + id : path, id ? "PUT" : "POST", input);
}

export function saveNote(path: string, input: ApiSchema<"NoteInput">) {
  return api(path, "POST", input);
}
