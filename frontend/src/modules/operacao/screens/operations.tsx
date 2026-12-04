"use client";

import { useState } from "react";
import { Card, Fault, Items, Wait } from "@/design-system";
import { api, type Entity, useResource } from "@/shared/api";
import {
  ActionForm,
  choices,
  email,
  field,
  nullable,
  options,
  required,
  text,
} from "@/shared/forms";
import { statuses } from "@/shared/lib";

type Clinic = Entity & { slug: string; state: string; plan: string };
type Interest = Entity & { clinic: string; email: string; createdAt: string };
const planChoices = choices({ solo: "Solo", clinic: "Clínica" });
export function Operations() {
  const clinics = useResource<Clinic[]>("/operations/clinics");
  const interests = useResource<Interest[]>("/operations/interests");
  const [diagnostic, setDiagnostic] = useState<{
    name: string;
    plan: string;
    state: string;
    timeZone: string;
  }>();
  return (
    <>
      <Card title="Clínicas do piloto">
        {clinics.pending ? <Wait /> : null}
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
        <ActionForm
          label="Criar clínica e convidar administrador"
          reset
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
            await api("/operations/clinics", "POST", {
              name: text(data, "name"),
              slug: text(data, "slug"),
              plan: text(data, "plan"),
              adminName: text(data, "adminName"),
              adminEmail: text(data, "adminEmail"),
            });
            clinics.reload();
          }}
        />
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
            const clinic = clinics.data?.find(
              (item) => item.id === text(data, "clinic"),
            );
            if (!clinic) throw new Error("Selecione a clínica da simulação.");
            await api(
              "/operations/clinics/" + clinic.id + "/subscription",
              "PUT",
              {
                eventId: crypto.randomUUID(),
                sequence: Date.now(),
                plan: nullable(data, "plan") ?? clinic.plan,
                overdueSince: nullable(data, "overdueSince"),
              },
            );
            clinics.reload();
          }}
        />
      </Card>
      <Card title="Interesses recebidos">
        {interests.pending ? <Wait /> : null}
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
            setDiagnostic(
              await api(
                "/operations/support/" + text(data, "clinic") + "/diagnostics",
              ),
            );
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
