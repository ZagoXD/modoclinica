"use client";

import { useState } from "react";
import {
  Fault,
  Items,
  Section,
  SkeletonText,
  StatusBadge,
} from "@/design-system";
import type { Visit } from "@/shared/api";
import { ActionForm, field, nullable, text } from "@/shared/forms";
import { dateTime, money, statuses } from "@/shared/lib";
import { applyVisitAction, useVisitHistory } from "../api/schedule";
import { bookingSource, visitActions } from "../model/schedule";

export function VisitPanel({
  visit,
  canBook,
  isAdmin,
  writable,
  zone,
  onChanged,
}: {
  visit: Visit;
  canBook: boolean;
  isAdmin: boolean;
  writable: boolean;
  zone: string;
  onChanged: (visit: Visit) => void;
}) {
  const history = useVisitHistory(visit.id);
  const [openedAt] = useState(() => Date.now());
  const actions = visitActions(visit, canBook, isAdmin, openedAt);
  return (
    <>
      <p>
        {visit.procedureName} · {visit.dentistName} · {visit.unitName}
      </p>
      <p>
        {dateTime(visit.start, zone)} · <StatusBadge status={visit.status} /> ·{" "}
        {money(visit.amount)}
      </p>
      <p>Origem: {bookingSource(visit.source)}</p>
      <p>
        Modalidade: {visit.mode === "insurance" ? "Convênio" : "Particular"}
      </p>
      {visit.notes ? <p>{visit.notes}</p> : null}
      {writable && actions.length ? (
        <ActionForm
          fields={[
            field("action", "Ação da consulta", {
              options: actions,
              required: true,
            }),
            field("reason", "Motivo da alteração", { type: "textarea" }),
          ]}
          label="Aplicar ação"
          onSubmit={async (data) => {
            const updated = await applyVisitAction(visit.id, {
              action: text(data, "action"),
              reason: nullable(data, "reason"),
            });
            onChanged(updated);
          }}
        />
      ) : null}
      <Section title="Linha do tempo" level={3}>
        {history.pending ? <SkeletonText /> : null}
        <Fault error={history.error} />
        <Items items={history.data} empty="Sem eventos registrados.">
          {(rows) => (
            <ol>
              {rows.map((item) => (
                <li key={item.id}>
                  {dateTime(item.createdAt, zone)} ·{" "}
                  {statuses[item.status] ?? item.status} ·{" "}
                  {item.actorName ?? "Sistema"} {item.reason ?? ""}
                  {item.prior || item.updated ? (
                    <details>
                      <summary>Dados anteriores e novos</summary>
                      <p>{item.prior}</p>
                      <p>{item.updated}</p>
                    </details>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </Items>
      </Section>
    </>
  );
}
