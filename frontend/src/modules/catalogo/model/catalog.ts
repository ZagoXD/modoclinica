import type { ApiSchema, Entity } from "@/shared/api";
import { checked, field, nullable, number, text } from "@/shared/forms";

export type Coded = ApiSchema<"Insurer">;
export type Coverage = ApiSchema<"InsurancePlan">;
export type Procedure = ApiSchema<"Procedure">;
export type PriceTable = ApiSchema<"PriceTable">;
export type Line = ApiSchema<"PriceLine">;

export const scopeNames = {
  clinic: "Clínica",
  unit: "Unidade",
  dentist: "Dentista",
  insurance: "Plano de convênio",
};
export const active = (row?: Entity) =>
  field("active", "Ativo", { type: "checkbox", initial: row?.active ?? true });
export const name = (row?: Entity) =>
  field("name", "Nome", { initial: row?.name, required: true });
export const code = (row?: Coded, required = false) =>
  field("code", "Código", { initial: row?.code, required });
export const numeric = (
  key: string,
  label: string,
  initial: number | null,
  step = 1,
  required = true,
) => field(key, label, { type: "number", initial, min: 0, step, required });
export const basic = (data: FormData) => ({
  name: text(data, "name"),
  active: checked(data, "active"),
});
export const coded = (data: FormData) => ({
  ...basic(data),
  code: nullable(data, "code"),
});

export function tablePayload(data: FormData) {
  const scope = text(data, "scope");
  return {
    ...basic(data),
    scope,
    unitId: scope === "unit" ? nullable(data, "unitId") : null,
    dentistId: scope === "dentist" ? nullable(data, "dentistId") : null,
    planId: scope === "insurance" ? nullable(data, "planId") : null,
  };
}

export function linePayload(data: FormData) {
  return {
    amount: number(data, "amount"),
    duration: text(data, "duration") ? number(data, "duration") : null,
    active: checked(data, "active"),
  };
}
