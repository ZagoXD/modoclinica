"use client";

import { api, type Entity } from "@/lib/modo-api";
import {
  ActionForm,
  Card,
  Fault,
  Items,
  Wait,
  checked,
  choices,
  field,
  nullable,
  number,
  options,
  selected,
  text,
  timeToMinutes,
  useResource,
} from "./common";
import { Editor } from "./editor";

const weekdays = choices({
  1: "Segunda",
  2: "Terça",
  3: "Quarta",
  4: "Quinta",
  5: "Sexta",
  6: "Sábado",
  7: "Domingo",
});
const formatTime = (minutes: number | null) =>
  minutes === null
    ? "Fechado"
    : String(Math.floor(minutes / 60)).padStart(2, "0") +
      ":" +
      String(minutes % 60).padStart(2, "0");
const range = [
  { ...field("opens", "Abre", { type: "time" }) },
  { ...field("closes", "Fecha", { type: "time" }) },
];
const rangePayload = (data: FormData) => ({
  opens: text(data, "opens") ? timeToMinutes(text(data, "opens")) : null,
  closes: text(data, "closes") ? timeToMinutes(text(data, "closes")) : null,
});
const numeric = (key: string, label: string, initial: number, min = 0) =>
  field(key, label, { type: "number", required: true, initial, min });

type Contact = {
  address?: string;
  city?: string;
  uf?: string;
  postalCode?: string;
  phone?: string;
};
type Unit = Entity & Contact & { code: string; active: boolean };
type Settings = Entity &
  Contact & {
    description?: string;
    bookingInstructions?: string;
    cancellationPolicy?: string;
    timeZone: string;
    slotMinutes: number;
    bufferBefore: number;
    bufferAfter: number;
  };
type Hours = { opens: number | null; closes: number | null };
type Calendar = {
  weekly: (Hours & { weekday: number })[];
  exceptions: (Hours & { day: string })[];
};

const contactFields = (row?: Contact, required = false) => [
  field("address", "Endereço", { initial: row?.address, required }),
  field("city", "Cidade", { initial: row?.city, required }),
  field("uf", "UF", { initial: row?.uf, required }),
  field("postalCode", "CEP", { initial: row?.postalCode }),
  field("phone", "Telefone", { initial: row?.phone, type: "tel" }),
];
const contactPayload = (data: FormData) => ({
  address: nullable(data, "address"),
  city: nullable(data, "city"),
  uf: nullable(data, "uf"),
  postalCode: nullable(data, "postalCode"),
  phone: nullable(data, "phone"),
});

export function ClinicSettings({ editable }: { editable: boolean }) {
  const settings = useResource<Settings>("/clinic/settings");
  return (
    <Card title="Dados da clínica">
      {settings.pending ? <Wait /> : null}
      <Fault error={settings.error} />
      {settings.data ? (
        <ActionForm
          disabled={!editable}
          fields={[
            field("name", "Nome da clínica", {
              initial: settings.data.name,
              required: true,
            }),
            ...contactFields(settings.data),
            field("timeZone", "Fuso horário", {
              initial: settings.data.timeZone,
              required: true,
            }),
            numeric(
              "slotMinutes",
              "Grade padrão em minutos",
              settings.data.slotMinutes,
              5,
            ),
            numeric(
              "bufferBefore",
              "Margem antes (min)",
              settings.data.bufferBefore,
            ),
            numeric(
              "bufferAfter",
              "Margem após (min)",
              settings.data.bufferAfter,
            ),
            field("description", "Descrição", {
              type: "textarea",
              initial: settings.data.description,
            }),
            field("bookingInstructions", "Orientações de agendamento", {
              type: "textarea",
              initial: settings.data.bookingInstructions,
            }),
            field("cancellationPolicy", "Política de cancelamento", {
              type: "textarea",
              initial: settings.data.cancellationPolicy,
            }),
          ]}
          onSubmit={async (data) => {
            await api("/clinic/settings", "PUT", {
              name: text(data, "name"),
              ...contactPayload(data),
              timeZone: text(data, "timeZone"),
              slotMinutes: number(data, "slotMinutes"),
              bufferBefore: number(data, "bufferBefore"),
              bufferAfter: number(data, "bufferAfter"),
              description: nullable(data, "description"),
              bookingInstructions: nullable(data, "bookingInstructions"),
              cancellationPolicy: nullable(data, "cancellationPolicy"),
            });
          }}
        />
      ) : null}
    </Card>
  );
}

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
