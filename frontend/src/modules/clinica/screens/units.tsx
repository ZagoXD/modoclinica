"use client";

import { Fault, Items, Wait } from "@/design-system";
import { api, type Unit, useResource } from "@/shared/api";
import {
  ActionForm,
  checked,
  Editor,
  field,
  formatTime,
  range,
  rangePayload,
  text,
  weekdays,
} from "@/shared/forms";
import { contactFields, contactPayload } from "../model/contact";
import type { Calendar } from "../model/schedule";

function UnitHours({ unit, editable }: { unit: Unit; editable: boolean }) {
  const path = "/units/" + unit.id;
  const calendar = useResource<Calendar>(path + "/hours");
  return (
    <>
      <h3>Expediente de {unit.name}</h3>
      {calendar.pending ? <Wait /> : null}
      <Fault error={calendar.error} />
      <Items items={calendar.data?.weekly} empty="Sem expediente semanal.">
        {(rows) => (
          <ul>
            {rows.map((row) => (
              <li key={row.weekday}>
                {
                  weekdays.find((day) => day.value === String(row.weekday))
                    ?.label
                }{" "}
                · {formatTime(row.opens)} – {formatTime(row.closes)}
              </li>
            ))}
          </ul>
        )}
      </Items>
      <Items
        items={calendar.data?.exceptions}
        empty="Sem exceções de expediente."
      >
        {(rows) => (
          <ul>
            {rows.map((row) => (
              <li key={row.day}>
                {row.day} · {formatTime(row.opens)} – {formatTime(row.closes)}
              </li>
            ))}
          </ul>
        )}
      </Items>
      {editable ? (
        <div className="grid">
          <ActionForm
            fields={[
              field("weekday", "Dia da semana", {
                options: weekdays,
                required: true,
              }),
              ...range,
            ]}
            title="Expediente semanal"
            label="Salvar expediente"
            onSubmit={async (data) => {
              await api(
                path + "/hours/" + text(data, "weekday"),
                "PUT",
                rangePayload(data),
              );
              calendar.reload();
            }}
          >
            <p>Deixe os dois horários vazios para fechar no dia.</p>
          </ActionForm>
          <ActionForm
            fields={[
              field("day", "Data da exceção", { type: "date", required: true }),
              ...range,
            ]}
            label="Salvar exceção"
            onSubmit={async (data) => {
              await api(
                path + "/exceptions/" + text(data, "day"),
                "PUT",
                rangePayload(data),
              );
              calendar.reload();
            }}
          />
          {calendar.data?.exceptions.length ? (
            <ActionForm
              fields={[
                field("day", "Exceção", {
                  options: calendar.data.exceptions.map(({ day }) => ({
                    value: day,
                    label: day,
                  })),
                  required: true,
                }),
              ]}
              label="Remover exceção"
              onSubmit={async (data) => {
                await api(path + "/exceptions/" + text(data, "day"), "DELETE");
                calendar.reload();
              }}
            />
          ) : null}
        </div>
      ) : null}
    </>
  );
}

export function Units({ editable }: { editable: boolean }) {
  return (
    <Editor<Unit>
      title="Unidades"
      singular="unidade"
      path="/units"
      editable={editable}
      fields={(row) => [
        field("code", "Código da unidade", {
          initial: row?.code,
          required: true,
        }),
        field("name", "Nome da unidade", {
          initial: row?.name,
          required: true,
        }),
        ...contactFields(row, true),
        field("active", "Unidade ativa", {
          type: "checkbox",
          initial: row?.active ?? true,
        }),
      ]}
      payload={(data) => ({
        code: text(data, "code"),
        name: text(data, "name"),
        ...contactPayload(data),
        active: checked(data, "active"),
      })}
      renderDetail={(row) => <UnitHours unit={row} editable={editable} />}
    />
  );
}
