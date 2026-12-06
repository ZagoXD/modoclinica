"use client";

import { Fault, Section, SkeletonText } from "@/design-system";
import { ActionForm, field, nullable, options, text } from "@/shared/forms";
import {
  assignUnit,
  inviteDentist,
  saveDentist,
  useDentistDetail,
} from "../api/dentists";
import { type Dentist, dentistFields, dentistPayload } from "../model/dentist";
import { WeekSummary } from "./dentist-week";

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
    detail.data?.units.map(({ unitId, room }) => ({
      value: unitId,
      label: unitName(unitId),
      room,
    })) ?? [];
  return (
    <>
      {detail.pending ? <SkeletonText /> : null}
      <Fault error={detail.error ?? units.error ?? specialties.error} />
      {detail.data ? (
        <>
          <Section title={"Unidades e expediente de " + row.name} level={3}>
            <WeekSummary
              hours={detail.data.hours}
              units={assigned}
              editable={editable}
            />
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
