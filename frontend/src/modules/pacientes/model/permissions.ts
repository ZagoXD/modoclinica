import type { Actor, ApiSchema } from "@/shared/api";
import { choices } from "@/shared/forms";

export const ageGroups = choices({
  adult: "Adulto",
  minor: "Menor de idade",
  unknown: "Pendente",
});

export function canEditPatient(actor: Actor, writable: boolean) {
  return writable && actor.role !== "dentist";
}

export function canReadNotes(actor: Actor) {
  return actor.role !== "reception" || actor.notesAccess;
}

export function noteOptions(
  notes: ApiSchema<"PatientNote">[] | undefined,
  actor: Actor,
) {
  return (notes ?? [])
    .filter(
      (note) =>
        !note.parentId &&
        (actor.role === "admin" || note.authorId === actor.id),
    )
    .map((note) => ({ value: note.id, label: note.body.slice(0, 70) }));
}

export function patientSavedMessage(repeated: boolean) {
  return repeated
    ? "Paciente salvo. Este telefone também está em outro cadastro do dentista."
    : "Paciente salvo.";
}
