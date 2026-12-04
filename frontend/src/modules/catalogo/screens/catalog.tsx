"use client";

import { Fault, Items, Wait } from "@/design-system";
import { api, type Entity, useResource } from "@/shared/api";
import {
  ActionForm,
  checked,
  choices,
  Editor,
  field,
  nullable,
  number,
  options,
  selected,
  text,
} from "@/shared/forms";
import { money } from "@/shared/lib";

type Coded = Entity & { code: string | null };
type Coverage = Coded & { insurerId: string };
type Procedure = Coded & {
  specialtyId: string | null;
  duration: number;
  basePrice: number;
  bufferBefore: number;
  bufferAfter: number;
  instructions: string | null;
  dentistIds: string[];
};
type PriceTable = Entity & {
  scope: string;
  unitId: string | null;
  dentistId: string | null;
  planId: string | null;
};
type Line = {
  procedureId: string;
  amount: number;
  duration: number | null;
  active: boolean;
};
const scopeNames = {
  clinic: "Clínica",
  unit: "Unidade",
  dentist: "Dentista",
  insurance: "Plano de convênio",
};
const active = (row?: Entity) =>
  field("active", "Ativo", { type: "checkbox", initial: row?.active ?? true });
const name = (row?: Entity) =>
  field("name", "Nome", { initial: row?.name, required: true });
const code = (row?: Coded, required = false) =>
  field("code", "Código", { initial: row?.code, required });
const numeric = (
  key: string,
  label: string,
  initial: number | null,
  step = 1,
  required = true,
) => field(key, label, { type: "number", initial, min: 0, step, required });
const basic = (data: FormData) => ({
  name: text(data, "name"),
  active: checked(data, "active"),
});
const coded = (data: FormData) => ({
  ...basic(data),
  code: nullable(data, "code"),
});

function Lines({
  table,
  procedures,
  editable,
}: {
  table: PriceTable;
  procedures?: Procedure[];
  editable: boolean;
}) {
  const path = "/price-tables/" + table.id + "/lines";
  const lines = useResource<Line[]>(path);
  return (
    <>
      <h3>Tarifas de {table.name}</h3>
      {lines.pending ? <Wait /> : null}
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
            await api(path + "/" + text(data, "procedure"), "PUT", {
              amount: number(data, "amount"),
              duration: text(data, "duration")
                ? number(data, "duration")
                : null,
              active: checked(data, "active"),
            });
            lines.reload();
          }}
        />
      ) : null}
    </>
  );
}

export function Catalog({ editable }: { editable: boolean }) {
  const specialties = useResource<Entity[]>("/specialties");
  const dentists = useResource<Entity[]>("/dentists");
  const insurers = useResource<Coded[]>("/insurers");
  const plans = useResource<Coverage[]>("/insurance-plans");
  const procedures = useResource<Procedure[]>("/procedures");
  const units = useResource<Entity[]>("/units");
  const refresh = () => {
    specialties.reload();
    insurers.reload();
    plans.reload();
    procedures.reload();
  };
  return (
    <>
      <Fault
        error={
          specialties.error ??
          dentists.error ??
          insurers.error ??
          plans.error ??
          procedures.error ??
          units.error
        }
      />
      <button className="secondary" onClick={refresh}>
        Atualizar opções do catálogo
      </button>
      <div className="grid">
        <Editor
          title="Especialidades"
          singular="especialidade"
          path="/specialties"
          editable={editable}
          fields={(row) => [name(row), active(row)]}
          payload={basic}
          onChanged={refresh}
        />
        <Editor<Coded>
          title="Operadoras"
          singular="operadora"
          path="/insurers"
          editable={editable}
          fields={(row) => [name(row), code(row), active(row)]}
          payload={coded}
          onChanged={refresh}
        />
        <Editor<Coverage>
          title="Convênios"
          singular="plano de convênio"
          path="/insurance-plans"
          editable={editable}
          fields={(row) => [
            name(row),
            code(row),
            active(row),
            field("insurerId", "Operadora", {
              initial: row?.insurerId,
              options: options(insurers.data),
              required: true,
            }),
          ]}
          payload={(data) => ({
            ...coded(data),
            insurerId: text(data, "insurerId"),
          })}
          onChanged={refresh}
        />
        <Editor<Procedure>
          title="Procedimentos"
          singular="procedimento"
          path="/procedures"
          editable={editable}
          fields={(row) => [
            name(row),
            code(row, true),
            active(row),
            field("specialtyId", "Especialidade", {
              options: options(specialties.data),
              initial: row?.specialtyId,
            }),
            numeric("duration", "Duração (min)", row?.duration ?? 30),
            numeric("basePrice", "Preço-base (R$)", row?.basePrice ?? 0, 0.01),
            numeric(
              "bufferBefore",
              "Margem antes (min)",
              row?.bufferBefore ?? 0,
            ),
            numeric("bufferAfter", "Margem após (min)", row?.bufferAfter ?? 0),
            field("instructions", "Orientações", {
              type: "textarea",
              initial: row?.instructions,
            }),
            field("dentistIds", "Dentistas elegíveis (vazio libera todos)", {
              options: options(dentists.data),
              multiple: true,
              initial: row?.dentistIds,
            }),
          ]}
          payload={(data) => ({
            ...coded(data),
            specialtyId: nullable(data, "specialtyId"),
            duration: number(data, "duration"),
            basePrice: number(data, "basePrice"),
            bufferBefore: number(data, "bufferBefore"),
            bufferAfter: number(data, "bufferAfter"),
            instructions: nullable(data, "instructions"),
            dentistIds: selected(data, "dentistIds"),
          })}
          onChanged={refresh}
        />
        <Editor<PriceTable>
          title="Tabelas de preços"
          singular="tabela de preços"
          path="/price-tables"
          editable={editable}
          fields={(row) => [
            name(row),
            active(row),
            field("scope", "Escopo", {
              options: choices(scopeNames),
              required: true,
              initial: row?.scope ?? "clinic",
            }),
            field("unitId", "Unidade (escopo unidade)", {
              options: options(units.data),
              initial: row?.unitId,
            }),
            field("dentistId", "Dentista (escopo dentista)", {
              options: options(dentists.data),
              initial: row?.dentistId,
            }),
            field("planId", "Plano (escopo convênio)", {
              options: options(plans.data),
              initial: row?.planId,
            }),
          ]}
          payload={(data) => {
            const scope = text(data, "scope");
            return {
              ...basic(data),
              scope,
              unitId: scope === "unit" ? nullable(data, "unitId") : null,
              dentistId:
                scope === "dentist" ? nullable(data, "dentistId") : null,
              planId: scope === "insurance" ? nullable(data, "planId") : null,
            };
          }}
          renderDetail={(row) => (
            <Lines
              table={row}
              procedures={procedures.data}
              editable={editable}
            />
          )}
        />
      </div>
    </>
  );
}
