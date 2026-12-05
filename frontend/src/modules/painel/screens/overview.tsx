"use client";

import Link from "next/link";
import {
  EmptyState,
  Icon,
  Metrics,
  Progress,
  Section,
  StatusBadge,
} from "@/design-system";
import type { Dashboard } from "@/shared/api";
import { checklist } from "../model/overview";
import { Notifications } from "../ui/notifications";

export function Overview({ summary }: { summary: Dashboard }) {
  const { appointments, metrics, setup, timeZone } = summary;
  const time = new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  });
  const done = setup ? checklist.filter(({ key }) => setup[key]).length : 0;
  return (
    <>
      <Metrics
        label="Indicadores da clínica"
        items={[
          { label: "Consultas de hoje", value: metrics.today },
          { label: "Pendentes", value: metrics.pending },
          { label: "Pacientes", value: metrics.patients },
          { label: "Dentistas", value: metrics.dentists },
          { label: "Procedimentos", value: metrics.procedures },
        ]}
      />
      <div className="overview-workspace">
        <Section
          className="card"
          title="Consultas de hoje"
          actions={
            <Link className="btn btn-ghost btn-sm" href="/agenda">
              Abrir agenda
            </Link>
          }
        >
          {appointments.length ? (
            <ul className="appts">
              {appointments.map((visit) => (
                <li key={visit.id} className="appt">
                  <time dateTime={visit.start}>
                    {time.format(new Date(visit.start))}
                  </time>
                  <span className="appt-who">
                    <b>{visit.patient}</b>
                    <span>
                      {visit.dentist}, {visit.unit}
                    </span>
                  </span>
                  <StatusBadge status={visit.status} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nenhuma consulta hoje.">
              As consultas marcadas para hoje aparecem aqui.
            </EmptyState>
          )}
        </Section>
        <div className="overview-side">
          {setup ? (
            <Section
              className="card"
              title="Primeiros passos"
              actions={
                <span className="muted">
                  {done} de {checklist.length}
                </span>
              }
            >
              <Progress
                value={done}
                max={checklist.length}
                label="Configuração inicial"
              />
              <ul className="steps">
                {checklist.map(({ key, href, label }) => (
                  <li
                    key={key}
                    className={setup[key] ? "step step-done" : "step"}
                  >
                    <span className="step-mark" aria-hidden="true">
                      {setup[key] ? <Icon name="check" /> : null}
                    </span>
                    <span className="step-label">
                      {label}
                      <span className="sr-only">
                        {setup[key] ? ": concluído" : ": pendente"}
                      </span>
                    </span>
                    {setup[key] ? null : (
                      <Link className="btn btn-ghost btn-sm" href={href}>
                        Configurar
                        <span className="sr-only"> {label}</span>
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          <Notifications zone={timeZone} />
        </div>
      </div>
    </>
  );
}
