"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { PublicShell, StatusBadge } from "@/design-system";
import { ActionForm, field, text } from "@/shared/forms";
import { registerInterest } from "../api/commercial";
import { PlanList } from "../ui/plan-list";

const email = field("email", "E-mail", { type: "email", required: true });

const features = [
  {
    title: "Agenda e consultas",
    description:
      "Veja a semana, filtre por dentista ou unidade e acompanhe confirmações, remarcações e faltas.",
    mark: "calendar",
  },
  {
    title: "Pacientes e equipe",
    description:
      "Encontre pacientes e responsáveis, organize os cadastros por dentista e gerencie os acessos da equipe.",
    mark: "people",
  },
  {
    title: "Procedimentos e preços",
    description:
      "Mantenha o catálogo, os preços por unidade e as condições de convênios no mesmo lugar.",
    mark: "catalog",
  },
];

export function Commercial({
  interestEnabled = true,
}: {
  interestEnabled?: boolean;
}) {
  const [protocol, setProtocol] = useState("");
  return (
    <PublicShell>
      <div className="marketing">
        <section className="site-hero" aria-labelledby="site-title">
          <div className="site-hero-copy">
            <p className="site-kicker">A rotina da sua clínica, em ordem</p>
            <h1 id="site-title">
              Gestão para clínicas <span>odontológicas</span>
            </h1>
            <p className="site-lead">
              Organize a agenda da recepção, os cadastros e os preços dos
              procedimentos em um só painel.
            </p>
            <div className="actions">
              <a className="btn btn-primary" href="#interesse">
                {interestEnabled ? "Tenho interesse" : "Conheça o piloto"}{" "}
                <span aria-hidden="true">↗</span>
              </a>
              <a className="btn btn-secondary" href="#planos">
                Ver planos
              </a>
            </div>
          </div>
          <div className="site-hero-visual">
            <Image
              src="/brand/clinica.webp"
              alt=""
              fill
              preload
              unoptimized
              sizes="(max-width: 800px) 100vw, 620px"
            />
            <figure className="site-preview">
              <figcaption>
                <strong>Agenda de hoje</strong>
                <small>Exemplo ilustrativo</small>
              </figcaption>
              <div>
                <time>08:30</time>
                <span>Avaliação</span>
                <StatusBadge status="confirmed" />
              </div>
              <div>
                <time>10:00</time>
                <span>Retorno</span>
                <StatusBadge status="scheduled" />
              </div>
            </figure>
          </div>
        </section>

        <section
          id="produto"
          className="site-section"
          aria-labelledby="product-title"
        >
          <header className="site-section-title">
            <p className="site-kicker">O painel</p>
            <h2 id="product-title">Da agenda ao cadastro</h2>
            <p>
              O que a sua equipe precisa para organizar o dia e acompanhar cada
              atendimento.
            </p>
          </header>
          <div className="site-features">
            {features.map(({ title, description, mark }) => (
              <article key={title}>
                <span
                  aria-hidden="true"
                  className={`site-feature-mark ${mark}`}
                />
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section
          id="planos"
          className="site-section site-plans"
          aria-labelledby="plans-title"
        >
          <header className="site-section-title">
            <p className="site-kicker">Valores mensais de referência</p>
            <h2 id="plans-title">Planos do piloto</h2>
            <p>
              Compare os limites para seu consultório ou clínica. A assinatura é
              simulada durante o piloto.
            </p>
          </header>
          <PlanList interestEnabled={interestEnabled} />
        </section>

        <section
          id="faq"
          className="site-section site-faq"
          aria-labelledby="faq-title"
        >
          <header className="site-section-title">
            <p className="site-kicker">Antes de começar</p>
            <h2 id="faq-title">Perguntas frequentes</h2>
          </header>
          <div>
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
                operacional.
              </p>
            </details>
            <details>
              <summary>Como funciona o piloto?</summary>
              <p>
                As contas do piloto usam dados sintéticos e a assinatura é
                simulada.
              </p>
            </details>
            <details>
              <summary>Já tenho acesso. Onde entro?</summary>
              <p>
                <Link href="/login">Entre no painel</Link> com o e-mail
                cadastrado pela sua clínica.
              </p>
            </details>
          </div>
        </section>

        <section
          id="interesse"
          className="site-section site-contact"
          aria-labelledby="interest-title"
        >
          <header className="site-section-title">
            <p className="site-kicker">Conheça o piloto</p>
            <h2 id="interest-title">
              {interestEnabled
                ? "Registrar interesse"
                : "Homologação em andamento"}
            </h2>
            <p>
              {interestEnabled
                ? "Deixe seu contato para conversar com a equipe sobre a rotina da sua clínica."
                : "O cadastro de interesse está fechado durante a homologação."}
            </p>
          </header>
          {interestEnabled && (
            <div className="site-contact-form">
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
              <small>
                Veja como usamos seu contato na{" "}
                <Link href="/privacidade">Política de Privacidade</Link>.
              </small>
            </div>
          )}
        </section>
      </div>
    </PublicShell>
  );
}
