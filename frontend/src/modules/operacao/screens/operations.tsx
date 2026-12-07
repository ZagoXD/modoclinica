"use client";

import type { ApiSchema } from "@/shared/api";

import { useState } from "react";
import {
  Button,
  Card,
  Fault,
  FormDialog,
  Icon,
  Items,
  SkeletonText,
  Toast,
} from "@/design-system";
import {
  createClinic,
  readDiagnostics,
  simulateBilling,
  useOperations,
} from "../api/operations";
import { planChoices, simulationInput } from "../model/billing";
import {
  ActionForm,
  email,
  field,
  options,
  required,
  text,
} from "@/shared/forms";
import { statuses } from "@/shared/lib";

export function Operations() {
  const { clinics, interests } = useOperations();
  const [diagnostic, setDiagnostic] =
    useState<ApiSchema<"ClinicDiagnostics">>();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState(0);
  return (
    <>
      <Card
        title="Clínicas do piloto"
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Icon name="mais" />
            Nova clínica
          </Button>
        }
      >
        {clinics.pending ? <SkeletonText /> : null}
        <Fault error={clinics.error} />
        <Items items={clinics.data}>
          {(rows) => (
            <ul className="records">
              {rows.map((row) => (
                <li key={row.id}>
                  <span>{row.name}</span>
                  <small>
                    {row.slug} · {row.plan} · {statuses[row.state] ?? row.state}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </Items>
        <FormDialog
          open={creating}
          onClose={() => setCreating(false)}
          title="Nova clínica"
          description="A clínica entra no piloto e o administrador recebe o convite por e-mail."
        >
          <ActionForm
            label="Adicionar clínica"
            fields={[
              required("name", "Nome da nova clínica"),
              required("slug", "Identificador da clínica"),
              field("plan", "Plano da nova clínica", {
                options: planChoices,
                required: true,
              }),
              required("adminName", "Nome do administrador"),
              email("adminEmail", "E-mail do administrador"),
            ]}
            onSubmit={async (data) => {
              await createClinic({
                name: text(data, "name"),
                slug: text(data, "slug"),
                plan: text(data, "plan"),
                adminName: text(data, "adminName"),
                adminEmail: text(data, "adminEmail"),
              });
              clinics.reload();
              setCreating(false);
              setCreated((count) => count + 1);
            }}
          />
        </FormDialog>
        {created ? (
          <Toast key={created} onDone={() => setCreated(0)}>
            Clínica criada e convite enviado.
          </Toast>
        ) : null}
      </Card>
      <Card title="Simular cobrança">
        <ActionForm
          label="Aplicar simulação"
          fields={[
            field("clinic", "Clínica da simulação", {
              options: options(clinics.data),
              required: true,
            }),
            field("plan", "Alterar plano", { options: planChoices }),
            field("overdueSince", "Em atraso desde (vazio para regularizar)", {
              type: "date",
            }),
          ]}
          onSubmit={async (data) => {
            const { clinicId, payload } = simulationInput(
              clinics.data,
              data,
              crypto.randomUUID(),
              Date.now(),
            );
            await simulateBilling(clinicId, payload);
            clinics.reload();
          }}
        />
      </Card>
      <Card title="Interesses recebidos">
        {interests.pending ? <SkeletonText /> : null}
        <Fault error={interests.error} />
        <Items items={interests.data}>
          {(rows) => (
            <ul className="records">
              {rows.map((row) => (
                <li key={row.id}>
                  <span>
                    {row.name} · {row.clinic}
                  </span>
                  <small>{row.email}</small>
                </li>
              ))}
            </ul>
          )}
        </Items>
      </Card>
      <Card title="Diagnóstico autorizado">
        <ActionForm
          label="Consultar diagnóstico"
          fields={[
            field("clinic", "Clínica do diagnóstico", {
              required: true,
              options: options(clinics.data),
            }),
          ]}
          onSubmit={async (data) => {
            setDiagnostic(undefined);
            setDiagnostic(await readDiagnostics(text(data, "clinic")));
          }}
        />
        {diagnostic ? (
          <p>
            {diagnostic.name} · {diagnostic.plan} · {diagnostic.state} ·{" "}
            {diagnostic.timeZone}
          </p>
        ) : null}
      </Card>
    </>
  );
}
