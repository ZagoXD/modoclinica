"use client";

import Image from "next/image";
import Link from "next/link";
import { type CSSProperties, useState } from "react";
import { Icon, type IconName, PublicShell, StatusBadge } from "@/design-system";
import { ActionForm, field, text } from "@/shared/forms";
import { registerInterest } from "../api/commercial";
import { PlanList } from "../ui/plan-list";
import { useScrollReveal } from "../ui/use-scroll-reveal";

const email = field("email", "E-mail", { type: "email", required: true });

const features: Array<{
  title: string;
  description: string;
  mark: IconName;
}> = [
  {
    title: "Agenda e consultas",
    description:
      "Veja a semana, filtre por dentista ou unidade e acompanhe confirmações, remarcações e faltas.",
    mark: "agenda",
  },
  {
    title: "Pacientes e equipe",
    description:
      "Encontre pacientes e responsáveis, organize os cadastros por dentista e gerencie os acessos da equipe.",
    mark: "pacientes",
  },
  {
    title: "Procedimentos e preços",
    description:
      "Mantenha o catálogo, os preços por unidade e as condições de convênios no mesmo lugar.",
    mark: "catalogo",
  },
];

export function Commercial({
  interestEnabled = true,
}: {
  interestEnabled?: boolean;
}) {
  const [protocol, setProtocol] = useState("");
  useScrollReveal();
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
                <span className="site-arrow" aria-hidden="true">
                  ↗
                </span>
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
          <header className="site-section-title" data-reveal="">
            <p className="site-kicker">O painel</p>
            <h2 id="product-title">Da agenda ao cadastro</h2>
            <p>
              O que a sua equipe precisa para organizar o dia e acompanhar cada
              atendimento.
            </p>
          </header>
          <div className="site-features" data-reveal="">
            {features.map(({ title, description, mark }, i) => (
              <article key={title} style={{ "--i": i } as CSSProperties}>
                <span aria-hidden="true" className="site-feature-mark">
                  <Icon name={mark} />
                </span>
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
          data-reveal=""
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
          data-reveal=""
        >
          <header className="site-section-title">
            <p className="site-kicker">Antes de começar</p>
            <h2 id="faq-title">Perguntas frequentes</h2>
          </header>
          <div>
            <details>
              <summary>
                Quem agenda a consulta?
                <Icon name="mais" />
              </summary>
              <p>
                A recepção registra a consulta após o contato do paciente com a
                clínica.
              </p>
            </details>
            <details>
              <summary>
                O que está incluído?
                <Icon name="mais" />
              </summary>
              <p>
                Agenda, cadastros, catálogo, convênios, preços e histórico
                operacional.
              </p>
            </details>
            <details>
              <summary>
                Como funciona o piloto?
                <Icon name="mais" />
              </summary>
              <p>
                As contas do piloto usam dados sintéticos e a assinatura é
                simulada.
              </p>
            </details>
            <details>
              <summary>
                Já tenho acesso. Onde entro?
                <Icon name="mais" />
              </summary>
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
          data-reveal=""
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
