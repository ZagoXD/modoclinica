"use client";

import { api, type ApiSchema, type Entity, useResource } from "@/shared/api";
import type { Protocol } from "../model/protocols";

export function useGovernance(search: string) {
  return {
    protocols: useResource<Protocol[]>("/privacy/requests"),
    grants: useResource<ApiSchema<"SupportGrant">[]>("/clinic/support-grants"),
    audit: useResource<ApiSchema<"AuditItem">[]>("/clinic/audit"),
    patients: useResource<Entity[]>(search ? "/patients/search" : null, {
      search,
    }),
  };
}

export function openProtocol(input: ApiSchema<"PrivacyInput">) {
  return api<Pick<Protocol, "id">>("/privacy/requests", "POST", input);
}

export function verifyIdentity(path: string, identityVerified: boolean) {
  return api(path + "/verify", "POST", { identityVerified });
}

export function prepareExport(path: string) {
  return api(path + "/export", "POST");
}

export function downloadExport(path: string) {
  return api<object>(path + "/download", "POST");
}

export function resolveProtocol(path: string, resolution: string) {
  return api(path + "/resolve", "POST", { resolution });
}

export function grantSupport(input: ApiSchema<"SupportInput">) {
  return api("/clinic/support-grants", "POST", input);
}

export function revokeSupport(id: string) {
  return api(`/clinic/support-grants/${id}/revoke`, "POST");
}
