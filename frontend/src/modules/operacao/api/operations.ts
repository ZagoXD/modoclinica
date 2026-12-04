"use client";

import { api, type ApiSchema, useResource } from "@/shared/api";
import type { Clinic } from "../model/billing";

export function useOperations() {
  return {
    clinics: useResource<Clinic[]>("/operations/clinics"),
    interests: useResource<ApiSchema<"InterestView">[]>(
      "/operations/interests",
    ),
  };
}

export function createClinic(input: ApiSchema<"ProvisionClinic">) {
  return api("/operations/clinics", "POST", input);
}

export function simulateBilling(
  id: string,
  input: ApiSchema<"BillingSimulation">,
) {
  return api(`/operations/clinics/${id}/subscription`, "PUT", input);
}

export function readDiagnostics(id: string) {
  return api<ApiSchema<"ClinicDiagnostics">>(
    `/operations/support/${id}/diagnostics`,
  );
}
