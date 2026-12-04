"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, Fault, Items, PublicShell, Wait } from "@/design-system";
import { api, type Plan, useResource } from "@/shared/api";
import { ActionForm, field, text } from "@/shared/forms";
import { money } from "@/shared/lib";

const email = field("email", "E-mail", { type: "email", required: true });

export function Commercial() {
  const plans = useResource<Plan[]>("/plans");
  const [protocol, setProtocol] = useState("");
  return (
    <PublicShell>
      <section className="hero">
        <h1>Gestão para clínicas odontológicas</h1>
        <p>
          Organize agenda, equipe, pacientes, procedimentos e preços em um
          painel para a rotina da clínica.
        </p>
        <div className="actions">
          <Link className="button" href="/login">
            Acessar painel
          </Link>
          <a href="#interesse">Tenho interesse</a>
        </div>
      </section>
      <section id="planos">
        <h2>Planos do piloto</h2>
        <p>Preços para referência. O piloto opera com assinatura simulada.</p>
        {plans.pending ? <Wait /> : null}
        <Fault error={plans.error} />
        <Items items={plans.data}>
          {(rows) => (
            <div className="grid">
              {rows.map((plan) => (
                <Card key={plan.code} title={plan.name}>
                  <p>
                    <strong>{money(plan.monthlyBrl)}</strong> por mês
                  </p>
                  <p>
                    {plan.dentists} dentistas · {plan.units} unidades ·{" "}
                    {plan.logins} acessos
                  </p>
                </Card>
              ))}
            </div>
          )}
        </Items>
      </section>
      <section id="interesse">
        <Card title="Registrar interesse">
          <ActionForm
            reset
            label="Enviar interesse"
            fields={[
              field("name", "Seu nome", { required: true }),
              field("clinic", "Clínica", { required: true }),
              email,
            ]}
            onSubmit={async (data) => {
              setProtocol("");
              const result = await api<{ protocol: string }>(
                "/interests",
                "POST",
                {
                  name: text(data, "name"),
                  clinic: text(data, "clinic"),
                  email: text(data, "email"),
                },
              );
              setProtocol(result.protocol);
            }}
          />
          {protocol ? (
            <p role="status">
              Interesse recebido. Protocolo <code>{protocol}</code>.
            </p>
          ) : null}
        </Card>
      </section>
      <section id="faq">
        <h2>Perguntas frequentes</h2>
        <details>
          <summary>Quem agenda a consulta?</summary>
          <p>
            A recepção registra a consulta após o contato do paciente com a
            clínica.
          </p>
        </details>
        <details>
          <summary>O que está incluído?</summary>
          <p>
            Agenda, cadastros, catálogo, convênios, preços e histórico
            operacional. O piloto usa dados sintéticos.
          </p>
        </details>
      </section>
    </PublicShell>
  );
}
