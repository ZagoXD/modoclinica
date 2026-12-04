"use client";

import { api, type ApiSchema, useResource } from "@/shared/api";
import type { User } from "../model/users";

export function useUsers() {
  return useResource<User[]>("/clinic/users");
}

export function useSubscription(allowed: boolean) {
  return useResource<ApiSchema<"SubscriptionView">>(
    allowed ? "/clinic/subscription" : null,
  );
}

export function inviteUser(input: ApiSchema<"InviteUser">) {
  return api("/clinic/users/invite", "POST", input);
}

export function setUserActive(id: string, value: boolean) {
  return api(`/clinic/users/${id}/active`, "PUT", { value });
}

export function reissueInvitation(id: string) {
  return api(`/clinic/users/${id}/reissue`, "POST");
}

export function setNotesAccess(id: string, value: boolean) {
  return api(`/clinic/users/${id}/notes-access`, "PUT", { value });
}
