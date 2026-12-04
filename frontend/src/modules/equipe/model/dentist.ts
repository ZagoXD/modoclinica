import type { ApiSchema } from "@/shared/api";
import {
  choices,
  field,
  nullable,
  number,
  numeric,
  rangePayload,
  selected,
  text,
} from "@/shared/forms";

export type Dentist = ApiSchema<"Dentist">;

export const dentistFields = (dentist?: Dentist) => [
  field("name", "Nome do dentista", { initial: dentist?.name, required: true }),
  field("cro", "Número do CRO", { initial: dentist?.cro }),
  field("croUf", "UF do CRO", { initial: dentist?.croUf }),
  field("phone", "Telefone do dentista", {
    initial: dentist?.phone,
    type: "tel",
  }),
  field("email", "E-mail do dentista", {
    initial: dentist?.email,
    type: "email",
  }),
  field("state", "Situação do dentista", {
    initial: dentist?.state ?? "draft",
    options: choices({
      draft: "Rascunho",
      active: "Ativo",
      inactive: "Inativo",
    }),
    required: true,
  }),
  numeric("bufferBefore", "Margem antes (min)", dentist?.bufferBefore ?? 0),
  numeric("bufferAfter", "Margem após (min)", dentist?.bufferAfter ?? 0),
];
export const dentistPayload = (data: FormData) => ({
  name: text(data, "name"),
  cro: nullable(data, "cro"),
  croUf: nullable(data, "croUf"),
  phone: nullable(data, "phone"),
  email: nullable(data, "email"),
  state: text(data, "state"),
  bufferBefore: number(data, "bufferBefore"),
  bufferAfter: number(data, "bufferAfter"),
  specialties: selected(data, "specialties"),
});

export function dentistHoursPayload(
  data: FormData,
): ApiSchema<"DentistHoursInput"> {
  const { opens, closes } = rangePayload(data);
  if (opens === null || closes === null)
    throw new Error("Informe o início e o fim do horário.");
  return { opens, closes, step: number(data, "step") };
}
