"use client";

import Link from "next/link";
import { Card, Fault, Items, Wait } from "@/design-system";
import { api, type Dashboard, useResource } from "@/shared/api";
import { ActionForm } from "@/shared/forms";
import { dateTime, statuses } from "@/shared/lib";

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

export function Overview({ summary }: { summary: Dashboard }) {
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
    </>
  );
}
