"use client";

import { Card, Fault, Wait } from "@/design-system";
import { api, useResource } from "@/shared/api";
import {
  ActionForm,
  field,
  nullable,
  number,
  numeric,
  text,
} from "@/shared/forms";
import { contactFields, contactPayload } from "../model/contact";
import type { Settings } from "../model/types";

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
