"use client";

import { Fault, Items, Section, Wait } from "@/design-system";
import type { Unit } from "@/shared/api";
import {
  ActionForm,
  field,
  formatTime,
  range,
  rangePayload,
  text,
  weekdays,
} from "@/shared/forms";
import {
  deleteException,
  saveException,
  saveHours,
  useUnitCalendar,
} from "../api/clinic";

export function UnitHours({
  unit,
  editable,
}: {
  unit: Unit;
  editable: boolean;
}) {
  const path = "/units/" + unit.id;
  const calendar = useUnitCalendar(path);
  return (
    <Section title={"Expediente de " + unit.name} level={3}>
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
              await saveHours(path, text(data, "weekday"), rangePayload(data));
              calendar.reload();
            }}
          >
            <p>Deixe os dois horários vazios para fechar no dia.</p>
          </ActionForm>
          <ActionForm
            title="Exceção de expediente"
            fields={[
              field("day", "Data da exceção", { type: "date", required: true }),
              ...range,
            ]}
            label="Salvar exceção"
            onSubmit={async (data) => {
              await saveException(path, text(data, "day"), rangePayload(data));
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
                await deleteException(path, text(data, "day"));
                calendar.reload();
              }}
            />
          ) : null}
        </div>
      ) : null}
    </Section>
  );
}
