"use client";

import { api, type ApiSchema, type Plan, useResource } from "@/shared/api";

export function usePlans() {
  return useResource<Plan[]>("/plans");
}

export function registerInterest(interest: ApiSchema<"InterestInput">) {
  return api<{ protocol: ApiSchema<"InterestView">["id"] }>(
    "/interests",
    "POST",
    interest,
  );
}
