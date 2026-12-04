"use client";

import { api, type ApiSchema, type Entity, useResource } from "@/shared/api";
import type { Coded, Coverage, Line, Procedure } from "../model/catalog";

export function useCatalogOptions() {
  const specialties = useResource<Entity[]>("/specialties");
  const dentists = useResource<Entity[]>("/dentists");
  const insurers = useResource<Coded[]>("/insurers");
  const plans = useResource<Coverage[]>("/insurance-plans");
  const procedures = useResource<Procedure[]>("/procedures");
  const units = useResource<Entity[]>("/units");
  return {
    specialties,
    dentists,
    insurers,
    plans,
    procedures,
    units,
    refresh() {
      specialties.reload();
      insurers.reload();
      plans.reload();
      procedures.reload();
    },
  };
}

export function usePriceLines(path: string) {
  return useResource<Line[]>(path);
}

export function savePriceLine(
  path: string,
  procedure: string,
  input: ApiSchema<"LineInput">,
) {
  return api(path + "/" + procedure, "PUT", input);
}
