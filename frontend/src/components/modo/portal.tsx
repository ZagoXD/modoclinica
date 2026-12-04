"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ApiError,
  api,
  dateTime,
  statuses,
  type Actor,
  type Dashboard,
} from "@/lib/modo-api";
import {
  Access,
  Governance,
  Operations,
  Subscription,
  roleLabels,
} from "./administration";
import { Agenda } from "./agenda";
import { Catalog } from "./catalog";
import { ActionForm, Card, Fault, Items, Wait, useResource } from "./common";
import { ClinicSettings, Dentists, Units } from "./configuration";
import { Patients } from "./patients";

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
type Notice = {
  id: number;
  appointmentId: string | null;
  kind: string;
  createdAt: string;
  readAt: string | null;
};
const noticeLabels: Record<string, string> = {
  created: "Consulta agendada",
  edited: "Consulta atualizada",
  confirm: "Consulta confirmada",
  rescheduled: "Consulta remarcada",
  cancel: "Consulta cancelada",
  complete: "Consulta concluída",
  absent: "Falta registrada",
  restore: "Consulta restaurada",
};

function Overview({ summary, actor }: { summary: Dashboard; actor: Actor }) {
  const notifications = useResource<Notice[]>("/notifications");
  const stats: [string, number][] = [
    ["Consultas de hoje", summary.metrics.today],
    ["Pendentes", summary.metrics.pending],
    ["Pacientes", summary.metrics.patients],
    ["Dentistas", summary.metrics.dentists],
    ["Procedimentos", summary.metrics.procedures],
  ];
  return (
    <>
      <div className="metrics">
        {stats.map(([label, value]) => (
          <Card key={label} title={label}>
            <strong>{value}</strong>
          </Card>
        ))}
      </div>
      {summary.setup ? (
        <Card title="Configuração inicial">
          <ul>
            <li>
              <Link href="/configuracoes">Unidades</Link> ·{" "}
              {summary.setup.units ? "Concluído" : "Pendente"}
            </li>
            <li>
              <Link href="/configuracoes">Expediente</Link> ·{" "}
              {summary.setup.unitHours ? "Concluído" : "Pendente"}
            </li>
            <li>
              <Link href="/equipe">Equipe</Link> ·{" "}
              {summary.setup.dentists ? "Concluído" : "Pendente"}
            </li>
            <li>
              <Link href="/catalogo">Procedimentos</Link> ·{" "}
              {summary.setup.procedures ? "Concluído" : "Pendente"}
            </li>
          </ul>
        </Card>
      ) : null}
      <Card title="Consultas de hoje">
        <Items items={summary.appointments}>
          {(appointments) => (
            <ul className="records">
              {appointments.map((visit) => (
                <li key={visit.id}>
                  <span>
                    {visit.patient} · {visit.dentist}
                  </span>
                  <small>
                    {dateTime(visit.start, summary.timeZone)} · {visit.unit} ·{" "}
                    {statuses[visit.status]}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </Items>
        <Link href="/agenda">Abrir agenda</Link>
      </Card>
      <Card title="Notificações">
        {notifications.pending ? <Wait /> : null}
        <Fault error={notifications.error} />
        <Items items={notifications.data}>
          {(rows) => (
            <ul className="records">
              {rows.map((notice) => (
                <li key={notice.id}>
                  <span>
                    {noticeLabels[notice.kind] ?? notice.kind} ·{" "}
                    {dateTime(notice.createdAt, summary.timeZone)}
                  </span>
                  {notice.readAt ? (
                    <small>Lida</small>
                  ) : (
                    <ActionForm
                      fields={[]}
                      label="Marcar como lida"
                      onSubmit={async () => {
                        await api(
                          "/notifications/" + notice.id + "/read",
                          "PUT",
                        );
                        notifications.reload();
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </Items>
      </Card>
      {actor.role === "admin" ? <Subscription allowed /> : null}
    </>
  );
}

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
      content = <Overview summary={summary.data} actor={actor} />;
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
