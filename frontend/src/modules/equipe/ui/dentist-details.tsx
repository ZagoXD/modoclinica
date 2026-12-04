"use client";

import { Fault, Items, Section, Wait } from "@/design-system";
import {
  ActionForm,
  field,
  formatTime,
  nullable,
  numeric,
  options,
  range,
  text,
  weekdays,
} from "@/shared/forms";
import {
  assignUnit,
  inviteDentist,
  saveDentist,
  saveDentistHours,
  useDentistDetail,
} from "../api/dentists";
import {
  type Dentist,
  dentistFields,
  dentistHoursPayload,
  dentistPayload,
} from "../model/dentist";

export function DentistDetails({
  row,
  editable,
  reload,
}: {
  row: Dentist;
  editable: boolean;
  reload: () => void;
}) {
  const path = "/dentists/" + row.id;
  const { detail, units, specialties } = useDentistDetail(path);
  const unitName = (id: string) =>
    units.data?.find((unit) => unit.id === id)?.name ?? "Unidade";
  const assigned =
    detail.data?.units.map(({ unitId }) => ({
      value: unitId,
      label: unitName(unitId),
    })) ?? [];
  return (
    <>
      {detail.pending ? <Wait /> : null}
      <Fault error={detail.error ?? units.error ?? specialties.error} />
      {detail.data ? (
        <>
          <Section title={"Vínculos e horários de " + row.name} level={3}>
            <Items items={detail.data.units} empty="Sem unidades vinculadas.">
              {(rows) => (
                <ul>
                  {rows.map((unit) => (
                    <li key={unit.unitId}>
                      {unitName(unit.unitId)} {unit.room ?? ""}
                    </li>
                  ))}
                </ul>
              )}
            </Items>
            <Items items={detail.data.hours} empty="Sem expediente.">
              {(rows) => (
                <ul>
                  {rows.map((hour) => (
                    <li key={hour.unitId + hour.weekday}>
                      {unitName(hour.unitId)} ·{" "}
                      {
                        weekdays.find(
                          ({ value }) => value === String(hour.weekday),
                        )?.label
                      }{" "}
                      · {formatTime(hour.opens)} – {formatTime(hour.closes)}
                    </li>
                  ))}
                </ul>
              )}
            </Items>
            {editable ? (
              <>
                <ActionForm
                  fields={[
                    ...dentistFields(detail.data.dentist),
                    field("specialties", "Especialidades", {
                      options: options(specialties.data),
                      multiple: true,
                      initial: detail.data.specialties,
                    }),
                  ]}
                  label="Salvar dentista"
                  onSubmit={async (data) => {
                    await saveDentist(path, dentistPayload(data));
                    reload();
                  }}
                />
                <div className="grid">
                  <ActionForm
                    fields={[
                      field("unit", "Unidade do dentista", {
                        options: options(
                          units.data?.filter((unit) => unit.active),
                        ),
                        required: true,
                      }),
                      field("room", "Sala"),
                    ]}
                    label="Vincular unidade"
                    onSubmit={async (data) => {
                      await assignUnit(path, text(data, "unit"), {
                        room: nullable(data, "room"),
                      });
                      detail.reload();
                    }}
                  />
                  {assigned.length ? (
                    <ActionForm
                      fields={[
                        field("unit", "Unidade do horário", {
                          options: assigned,
                          required: true,
                        }),
                        field("weekday", "Dia do horário", {
                          options: weekdays,
                          required: true,
                        }),
                        ...range.map((item) => ({ ...item, required: true })),
                        numeric("step", "Intervalo em minutos", 30, 5),
                      ]}
                      title="Horário do dentista"
                      label="Salvar horário do dentista"
                      onSubmit={async (data) => {
                        await saveDentistHours(
                          path,
                          text(data, "unit"),
                          text(data, "weekday"),
                          dentistHoursPayload(data),
                        );
                        detail.reload();
                      }}
                    />
                  ) : null}
                </div>
                {row.email && row.state === "active" ? (
                  <ActionForm
                    fields={[]}
                    label="Enviar convite de dentista"
                    onSubmit={async () => {
                      await inviteDentist(path);
                    }}
                  />
                ) : null}
              </>
            ) : null}
          </Section>
        </>
      ) : null}
    </>
  );
}
