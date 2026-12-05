"use client";

import Link from "next/link";
import { Badge, EmptyState, Section, StatusBadge } from "@/design-system";
import type { Dashboard } from "@/shared/api";
import { dateTime } from "@/shared/lib";
import { checklist } from "../model/overview";
import { Notifications } from "../ui/notifications";

export function Overview({ summary }: { summary: Dashboard }) {
  const { appointments, metrics, setup, timeZone } = summary;
  const stats = [
    ["Consultas de hoje", metrics.today],
    ["Pendentes", metrics.pending],
    ["Pacientes", metrics.patients],
    ["Dentistas", metrics.dentists],
    ["Procedimentos", metrics.procedures],
  ];
  return (
    <>
      <dl className="overview-metrics" aria-label="Indicadores da clínica">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="overview-workspace">
        <Section
          title="Consultas de hoje"
          actions={
            <Link className="btn btn-secondary" href="/agenda">
              Abrir agenda
            </Link>
          }
        >
          {appointments.length ? (
            <ul className="records">
              {appointments.map((visit) => (
                <li key={visit.id}>
                  <span>
                    {visit.patient} · {visit.dentist}
                  </span>
                  <small>
                    {dateTime(visit.start, timeZone)} · {visit.unit}
                  </small>
                  <StatusBadge status={visit.status} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nenhuma consulta hoje." />
          )}
        </Section>
        <div className="overview-side">
          {setup ? (
            <Section title="Configuração inicial">
              <ul className="records">
                {checklist.map(({ key, href, label }) => (
                  <li key={key}>
                    <Link href={href}>{label}</Link>
                    {setup[key] ? (
                      <Badge tone="success">Concluído</Badge>
                    ) : (
                      <Badge>Pendente</Badge>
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
