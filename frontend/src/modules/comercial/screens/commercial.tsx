"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, PublicShell } from "@/design-system";
import { ActionForm, field, text } from "@/shared/forms";
import { registerInterest } from "../api/commercial";
import { PlanList } from "../ui/plan-list";

const email = field("email", "E-mail", { type: "email", required: true });

export function Commercial() {
  const [protocol, setProtocol] = useState("");
  return (
    <PublicShell>
      <section className="site-hero" aria-labelledby="site-title">
        <h1 id="site-title">Gestão para clínicas odontológicas</h1>
        <p>
          Organize agenda, equipe, pacientes, procedimentos e preços em um
          painel para a rotina da clínica.
        </p>
        <div className="actions">
          <Link className="btn btn-primary" href="/login">
            Acessar painel
          </Link>
          <a className="btn btn-secondary" href="#interesse">
            Tenho interesse
          </a>
        </div>
      </section>
      <section
        id="planos"
        className="site-section"
        aria-labelledby="plans-title"
      >
        <h2 id="plans-title">Planos do piloto</h2>
        <p>Preços para referência. O piloto opera com assinatura simulada.</p>
        <PlanList />
      </section>
      <section id="interesse" className="site-section">
        <Card title="Registrar interesse">
          <ActionForm
            reset
            label="Enviar interesse"
            successMessage={
              <>
                Interesse recebido. Protocolo <code>{protocol}</code>.
              </>
            }
            fields={[
              field("name", "Seu nome", { required: true }),
              field("clinic", "Clínica", { required: true }),
              email,
            ]}
            onSubmit={async (data) => {
              const result = await registerInterest({
                name: text(data, "name"),
                clinic: text(data, "clinic"),
                email: text(data, "email"),
              });
              setProtocol(result.protocol);
            }}
          />
        </Card>
      </section>
      <section
        id="faq"
        className="site-section site-faq"
        aria-labelledby="faq-title"
      >
        <h2 id="faq-title">Perguntas frequentes</h2>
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
