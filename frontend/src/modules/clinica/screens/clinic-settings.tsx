"use client";

import { Card, Fault, SkeletonText } from "@/design-system";
import {
  ActionForm,
  field,
  nullable,
  number,
  numeric,
  text,
} from "@/shared/forms";
import { saveSettings, useClinicSettings } from "../api/clinic";
import { contactFields, contactPayload } from "../model/contact";
import type { Settings } from "../model/types";

const minutes = (value: number) => (value ? `${value} min` : "Sem margem");

/** Os dados como texto, para quem pode ver mas não editar. */
function SettingsView({ settings }: { settings: Settings }) {
  const rows: [string, string | null | undefined][] = [
    ["Nome da clínica", settings.name],
    [
      "Endereço",
      [settings.address, settings.city && `${settings.city}/${settings.uf}`]
        .filter(Boolean)
        .join(" · "),
    ],
    ["CEP", settings.postalCode],
    ["Telefone", settings.phone],
    ["Fuso horário", settings.timeZone],
    ["Intervalo padrão da agenda", `${settings.slotMinutes} min`],
    ["Margem antes da consulta", minutes(settings.bufferBefore)],
    ["Margem após a consulta", minutes(settings.bufferAfter)],
    ["Descrição", settings.description],
    ["Orientações de agendamento", settings.bookingInstructions],
    ["Política de cancelamento", settings.cancellationPolicy],
  ];
  return (
    <dl className="settings-view">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className={value ? undefined : "muted"}>
            {value || "Não informado"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function ClinicSettings({ editable }: { editable: boolean }) {
  const settings = useClinicSettings();
  return (
    <Card
      title="Dados da clínica"
      description={
        editable
          ? "Nome, contato, fuso e as regras gerais da agenda."
          : "Somente a administração altera estes dados."
      }
    >
      {settings.pending && !settings.data ? <SkeletonText lines={6} /> : null}
      <Fault error={settings.error} />
      {settings.data && !editable ? (
        <SettingsView settings={settings.data} />
      ) : null}
      {settings.data && editable ? (
        <ActionForm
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
            {
              ...numeric(
                "slotMinutes",
                "Intervalo padrão da agenda (min)",
                settings.data.slotMinutes,
                5,
              ),
              hint: "Valor inicial do intervalo entre horários ao montar o expediente de um dentista.",
            },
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
          label="Salvar dados da clínica"
          onSubmit={async (data) => {
            await saveSettings({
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
            settings.reload();
          }}
        />
      ) : null}
    </Card>
  );
}
