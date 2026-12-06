"use client";

import { useState } from "react";
import {
  Button,
  Fault,
  FormDialog,
  Icon,
  Items,
  Section,
  Toast,
  Wait,
} from "@/design-system";
import { ActionForm, field, nullable, options, text } from "@/shared/forms";
import {
  assignUnit,
  inviteDentist,
  saveDentist,
  useDentistDetail,
} from "../api/dentists";
import { type Dentist, dentistFields, dentistPayload } from "../model/dentist";
import { DentistWeek, WeekSummary } from "./dentist-week";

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
  const [editingWeek, setEditingWeek] = useState(false);
  const [savedWeek, setSavedWeek] = useState(0);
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
          <Section
            title={"Unidades e expediente de " + row.name}
            level={3}
            actions={
              editable && assigned.length ? (
                <Button size="sm" onClick={() => setEditingWeek(true)}>
                  <Icon name="horario" />
                  Editar expediente
                </Button>
              ) : undefined
            }
          >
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
            <WeekSummary hours={detail.data.hours} units={assigned} />
            <FormDialog
              open={editingWeek}
              onClose={() => setEditingWeek(false)}
              title={"Expediente de " + row.name}
              description="Marque os dias de atendimento. A pausa, como o almoço, fica fora da agenda."
            >
              <DentistWeek
                path={path}
                hours={detail.data.hours}
                units={assigned}
                onSaved={() => {
                  setEditingWeek(false);
                  setSavedWeek((count) => count + 1);
                  detail.reload();
                }}
              />
            </FormDialog>
            {savedWeek ? (
              <Toast key={savedWeek}>Expediente salvo.</Toast>
            ) : null}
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
