"use client";

import { Fault, Items, Wait } from "@/design-system";
import { api, type Entity, type Unit, useResource } from "@/shared/api";
import {
  ActionForm,
  choices,
  Editor,
  field,
  formatTime,
  type Hours,
  nullable,
  number,
  numeric,
  options,
  range,
  rangePayload,
  selected,
  text,
  weekdays,
} from "@/shared/forms";

type Dentist = Entity & {
  cro?: string;
  croUf?: string;
  email?: string;
  phone?: string;
  bufferBefore: number;
  bufferAfter: number;
};
type DentistDetail = {
  dentist: Dentist;
  specialties: string[];
  units: { unitId: string; room: string | null }[];
  hours: (Hours & { unitId: string; weekday: number; step: number })[];
};

const dentistFields = (dentist?: Dentist) => [
  field("name", "Nome do dentista", { initial: dentist?.name, required: true }),
  field("cro", "Número do CRO", { initial: dentist?.cro }),
  field("croUf", "UF do CRO", { initial: dentist?.croUf }),
  field("phone", "Telefone do dentista", {
    initial: dentist?.phone,
    type: "tel",
  }),
  field("email", "E-mail do dentista", {
    initial: dentist?.email,
    type: "email",
  }),
  field("state", "Situação do dentista", {
    initial: dentist?.state ?? "draft",
    options: choices({
      draft: "Rascunho",
      active: "Ativo",
      inactive: "Inativo",
    }),
    required: true,
  }),
  numeric("bufferBefore", "Margem antes (min)", dentist?.bufferBefore ?? 0),
  numeric("bufferAfter", "Margem após (min)", dentist?.bufferAfter ?? 0),
];
const dentistPayload = (data: FormData) => ({
  name: text(data, "name"),
  cro: nullable(data, "cro"),
  croUf: nullable(data, "croUf"),
  phone: nullable(data, "phone"),
  email: nullable(data, "email"),
  state: text(data, "state"),
  bufferBefore: number(data, "bufferBefore"),
  bufferAfter: number(data, "bufferAfter"),
  specialties: selected(data, "specialties"),
});

function DentistDetails({
  row,
  editable,
  reload,
}: {
  row: Dentist;
  editable: boolean;
  reload: () => void;
}) {
  const path = "/dentists/" + row.id;
  const detail = useResource<DentistDetail>(path);
  const units = useResource<Unit[]>("/units");
  const specialties = useResource<Entity[]>("/specialties");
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
          <h3>Vínculos e horários de {row.name}</h3>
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
                  await api(path, "PUT", dentistPayload(data));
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
                    await api(path + "/units/" + text(data, "unit"), "PUT", {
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
                      await api(
                        path +
                          "/units/" +
                          text(data, "unit") +
                          "/hours/" +
                          text(data, "weekday"),
                        "PUT",
                        { ...rangePayload(data), step: number(data, "step") },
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
                    await api(path + "/invite", "POST");
                  }}
                />
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}

export function Dentists({ editable }: { editable: boolean }) {
  return (
    <Editor<Dentist>
      title="Equipe de dentistas"
      singular="dentista"
      path="/dentists"
      editable={editable}
      customEdit
      fields={() => dentistFields()}
      payload={dentistPayload}
      renderDetail={(row, reload) => (
        <DentistDetails row={row} editable={editable} reload={reload} />
      )}
    />
  );
}
