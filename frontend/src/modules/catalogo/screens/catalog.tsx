"use client";

import { Button, Fault } from "@/design-system";
import {
  choices,
  Editor,
  field,
  nullable,
  number,
  options,
  selected,
  text,
} from "@/shared/forms";
import { useCatalogOptions } from "../api/catalog";
import {
  active,
  basic,
  code,
  coded,
  name,
  numeric,
  scopeNames,
  tablePayload,
  type Coded,
  type Coverage,
  type PriceTable,
  type Procedure,
} from "../model/catalog";
import { Lines } from "../ui/price-lines";

export function Catalog({ editable }: { editable: boolean }) {
  const { specialties, dentists, insurers, plans, procedures, units, refresh } =
    useCatalogOptions();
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
      <Button variant="secondary" onClick={refresh}>
        Atualizar opções do catálogo
      </Button>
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
          payload={tablePayload}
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
