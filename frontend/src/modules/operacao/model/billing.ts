import type { ApiSchema } from "@/shared/api";
import { choices, nullable, text } from "@/shared/forms";

export type Clinic = ApiSchema<"ClinicItem">;
export const planChoices = choices({ solo: "Solo", clinic: "Clínica" });

export function simulationInput(
  clinics: Clinic[] | undefined,
  form: FormData,
  eventId: string,
  sequence: number,
) {
  const clinic = clinics?.find(({ id }) => id === text(form, "clinic"));
  if (!clinic) throw new Error("Selecione a clínica da simulação.");
  return {
    clinicId: clinic.id,
    payload: {
      eventId,
      sequence,
      plan: nullable(form, "plan") ?? clinic.plan,
      overdueSince: nullable(form, "overdueSince"),
    },
  };
}
