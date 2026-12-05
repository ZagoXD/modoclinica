"use client";

import { useState } from "react";
import { Button } from "@/design-system";
import { ApiError, type ApiSchema, type Entity } from "@/shared/api";
import {
  ActionForm,
  checked,
  choices,
  field,
  nullable,
  options,
  text,
} from "@/shared/forms";
import { savePatient } from "../api/patients";
import { ageGroups } from "../model/permissions";

type Detail = ApiSchema<"PatientDetail">;

export function PatientForm({
  patient,
  dentists,
  plans,
  admin,
  onSave,
  onOpen,
}: {
  patient?: Detail;
  dentists?: Entity[];
  plans?: Entity[];
  admin: boolean;
  onSave: (id: string, repeated: boolean) => void;
  onOpen: (id: string) => void;
}) {
  const row = patient?.patient;
  const [existing, setExisting] = useState<string>();
  return (
    <>
      <ActionForm
        label={row ? "Salvar paciente" : "Adicionar paciente"}
        fields={[
          ...(!row
            ? [
                field("dentistId", "Dentista do paciente", {
                  options: options(
                    dentists?.filter(({ state }) => state === "active"),
                  ),
                  required: true,
                }),
              ]
            : []),
          field("name", "Nome do paciente", {
            required: true,
            initial: row?.name,
          }),
          field("ageGroup", "Faixa etária", {
            options: ageGroups,
            initial: row?.ageGroup ?? "adult",
            required: true,
          }),
          field("dateOfBirth", "Data de nascimento", {
            type: "date",
            initial: patient?.dateOfBirth,
          }),
          field("cpf", "CPF", { initial: patient?.cpf }),
          field("phone", "Telefone do paciente", {
            type: "tel",
            initial: row?.phone,
          }),
          field("email", "E-mail do paciente", {
            type: "email",
            initial: row?.email,
          }),
          field("whatsApp", "Preferência por WhatsApp", {
            type: "checkbox",
            initial: row?.whatsApp,
          }),
          field("planId", "Convênio do paciente", {
            options: options(plans),
            initial: row?.planId,
          }),
          field("card", "Carteirinha", { initial: patient?.card }),
          ...(row
            ? [field("clearCard", "Remover carteirinha", { type: "checkbox" })]
            : []),
          field("state", "Situação do paciente", {
            options: choices({
              draft: "Rascunho",
              active: "Ativo",
              ...(admin || row?.state === "inactive"
                ? { inactive: "Inativo" }
                : {}),
            }),
            initial: row?.state ?? "draft",
            required: true,
          }),
        ]}
        onSubmit={async (data) => {
          setExisting(undefined);
          try {
            const result = await savePatient(row?.id, {
              dentistId: row?.dentistId ?? text(data, "dentistId"),
              name: text(data, "name"),
              ageGroup: text(data, "ageGroup"),
              dateOfBirth: nullable(data, "dateOfBirth"),
              cpf: nullable(data, "cpf"),
              phone: nullable(data, "phone"),
              email: nullable(data, "email"),
              whatsApp: checked(data, "whatsApp"),
              planId: nullable(data, "planId"),
              card: nullable(data, "card"),
              clearCard: checked(data, "clearCard"),
              state: text(data, "state"),
            });
            onSave(result.id, result.repeatedPhone);
          } catch (error) {
            if (
              error instanceof ApiError &&
              error.details.code === "duplicate_cpf"
            ) {
              setExisting(error.details.patientId);
            }
            throw error;
          }
        }}
      />
      {existing ? (
        <Button variant="secondary" onClick={() => onOpen(existing)}>
          Abrir cadastro existente
        </Button>
      ) : null}
    </>
  );
}
