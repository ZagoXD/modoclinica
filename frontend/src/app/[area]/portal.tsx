"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Fault, Wait } from "@/design-system";
import { Access, Subscription } from "@/modules/acessos";
import { Agenda } from "@/modules/agenda";
import { Catalog } from "@/modules/catalogo";
import { ClinicSettings, Units } from "@/modules/clinica";
import { Dentists } from "@/modules/equipe";
import { Operations } from "@/modules/operacao";
import { Patients } from "@/modules/pacientes";
import { Overview } from "@/modules/painel";
import { Governance } from "@/modules/privacidade";
import {
  type Actor,
  api,
  ApiError,
  type Dashboard,
  useResource,
} from "@/shared/api";
import { roleLabels } from "@/shared/auth";

const sections = {
  painel: "Visão geral",
  agenda: "Agenda",
  cadastros: "Pacientes",
  equipe: "Equipe",
  catalogo: "Catálogo",
  configuracoes: "Configurações",
  acessos: "Acessos",
  governanca: "Privacidade",
  operacao: "Operação",
} as const;
export type Area = keyof typeof sections;
const restricted: Area[] = ["acessos", "governanca"];
function ClinicContent({ actor, area }: { actor: Actor; area: Area }) {
  const summary = useResource<Dashboard>("/dashboard/summary");
  if (summary.pending) return <Wait />;
  if (summary.error) return <Fault error={summary.error} />;
  if (!summary.data) return null;
  const { billing, timeZone: zone } = summary.data;
  const admin = actor.role === "admin";
  const writable = billing.canOperate;
  let content;
  switch (area) {
    case "painel":
      content = (
        <>
          <Overview summary={summary.data} />
          {admin ? <Subscription allowed /> : null}
        </>
      );
      break;
    case "agenda":
      content = <Agenda actor={actor} writable={writable} zone={zone} />;
      break;
    case "cadastros":
      content = <Patients actor={actor} writable={writable} zone={zone} />;
      break;
    case "equipe":
      content = <Dentists editable={admin && writable} />;
      break;
    case "catalogo":
      content = <Catalog editable={admin && writable} />;
      break;
    case "configuracoes":
      content = (
        <>
          <ClinicSettings editable={admin && writable} />
          <Units editable={admin && writable} />
        </>
      );
      break;
    case "acessos":
      content = <Access writable={writable} />;
      break;
    case "governanca":
      content = <Governance writable={writable} zone={zone} />;
      break;
  }
  return (
    <>
      <p className="muted">{summary.data.clinic}</p>
      {billing.code === "suspended" ? (
        <p className="notice" role="status">
          Clínica suspensa. O painel está em modo de leitura e os direitos do
          titular seguem disponíveis.
        </p>
      ) : billing.code === "grace" || billing.showNotice ? (
        <p className="notice" role="status">
          Aviso de assinatura simulada. Dias em atraso: {billing.daysOverdue}.
        </p>
      ) : null}
      {content}
    </>
  );
}

export function Portal({ area }: { area: Area }) {
  const router = useRouter();
  const session = useResource<Actor>("/auth/me");
  const [error, setError] = useState<Error>();
  const [notice, setNotice] = useState("");
  const unauthorized =
    session.error instanceof ApiError && session.error.status === 401;
  useEffect(() => {
    if (unauthorized) router.replace("/login");
  }, [unauthorized, router]);

  const actor = session.data;
  if (!actor)
    return (
      <main id="conteudo" className="frame page">
        {session.pending || unauthorized ? (
          <Wait />
        ) : (
          <>
            <Fault error={session.error} />
            <button onClick={session.reload}>Tentar novamente</button>
          </>
        )}
      </main>
    );
  const isOperator = actor.role === "operator";
  const navigation = isOperator
    ? (["operacao"] as Area[])
    : (Object.keys(sections) as Area[]).filter(
        (key) =>
          key !== "operacao" &&
          (actor.role === "admin" || !restricted.includes(key)) &&
          (actor.role !== "dentist" ||
            !["equipe", "catalogo", "configuracoes"].includes(key)),
      );
  const current = isOperator && area === "painel" ? "operacao" : area;
  return (
    <>
      <header className="top">
        <div className="frame top-row">
          <Link className="brand" href="/painel">
            Modo Clínica
          </Link>
          <span>{roleLabels[actor.role]}</span>
          <div className="actions">
            <button
              className="secondary"
              onClick={async () => {
                try {
                  await api("/auth/refresh", "POST");
                  setNotice("Sessão renovada.");
                  setError(undefined);
                } catch (failure) {
                  setError(failure as Error);
                  if (failure instanceof ApiError && failure.status === 401)
                    router.replace("/login");
                }
              }}
            >
              Renovar sessão
            </button>
            <button
              className="secondary"
              onClick={async () => {
                try {
                  await api("/auth/logout", "POST");
                  router.replace("/login");
                } catch (failure) {
                  setError(failure as Error);
                }
              }}
            >
              Sair
            </button>
          </div>
        </div>
      </header>
      <div className="frame portal">
        <nav aria-label="Painel" className="navigation">
          {navigation.map((key) => (
            <Link
              key={key}
              href={"/" + key}
              aria-current={key === current ? "page" : undefined}
            >
              {sections[key]}
            </Link>
          ))}
        </nav>
        <main id="conteudo" className="page">
          <h1>{sections[current]}</h1>
          <Fault error={error} />
          {notice ? <p role="status">{notice}</p> : null}
          {!navigation.includes(current) ? (
            <p role="alert">Esta área exige outro perfil de acesso.</p>
          ) : isOperator ? (
            <Operations />
          ) : (
            <ClinicContent area={current} actor={actor} />
          )}
        </main>
      </div>
    </>
  );
}
