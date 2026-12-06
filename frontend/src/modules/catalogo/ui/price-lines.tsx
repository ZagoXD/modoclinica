"use client";

import { Fault, Items, Section, SkeletonText } from "@/design-system";
import { ActionForm, field, options, text } from "@/shared/forms";
import { money } from "@/shared/lib";
import { savePriceLine, usePriceLines } from "../api/catalog";
import {
  type PriceTable,
  type Procedure,
  linePayload,
  numeric,
} from "../model/catalog";

export function Lines({
  table,
  procedures,
  editable,
}: {
  table: PriceTable;
  procedures?: Procedure[];
  editable: boolean;
}) {
  const path = "/price-tables/" + table.id + "/lines";
  const lines = usePriceLines(path);
  return (
    <Section title={"Tarifas de " + table.name} level={3}>
      {lines.pending ? <SkeletonText /> : null}
      <Fault error={lines.error} />
      <Items items={lines.data} empty="Sem tarifas nesta tabela.">
        {(rows) => (
          <ul>
            {rows.map((line) => (
              <li key={line.procedureId}>
                {procedures?.find(
                  (procedure) => procedure.id === line.procedureId,
                )?.name ?? "Procedimento"}{" "}
                · {money(line.amount)}
                {line.duration ? " · " + line.duration + " min" : ""} ·{" "}
                {line.active ? "Ativa" : "Inativa"}
              </li>
            ))}
          </ul>
        )}
      </Items>
      {editable ? (
        <ActionForm
          fields={[
            field("procedure", "Procedimento da tarifa", {
              options: options(procedures),
              required: true,
            }),
            numeric("amount", "Valor em reais", null, 0.01),
            numeric("duration", "Duração alternativa (min)", null, 1, false),
            field("active", "Tarifa ativa", {
              type: "checkbox",
              initial: true,
            }),
          ]}
          label="Salvar tarifa"
          onSubmit={async (data) => {
            await savePriceLine(
              path,
              text(data, "procedure"),
              linePayload(data),
            );
            lines.reload();
          }}
        />
      ) : null}
    </Section>
  );
}
