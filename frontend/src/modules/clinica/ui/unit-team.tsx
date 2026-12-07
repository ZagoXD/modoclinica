"use client";

import { useId, useState } from "react";
import {
  Badge,
  Button,
  Fault,
  Field,
  FormDialog,
  Icon,
  Input,
  Section,
  SkeletonText,
  StatusBadge,
  Toast,
} from "@/design-system";
import { type Entity, type Unit, useResource } from "@/shared/api";
import {
  ActionForm,
  type DayLimit,
  field,
  formatTime,
  nullable,
  options,
  text,
  WeekEditor,
  weekdays,
} from "@/shared/forms";
import { cx } from "@/shared/lib";
import { assignDentist, saveDentistWeek, useUnitDentists } from "../api/clinic";
import { shortDays, type UnitDentist } from "../model/unit";

type Hours = UnitDentist["hours"][number];

const outside = (day: Hours, limit: DayLimit | undefined) =>
  !limit || day.opens < limit.opens || day.closes > limit.closes;

function DayCell({ day, limit }: { day?: Hours; limit?: DayLimit }) {
  if (!day)
    return (
      <td className="is-off">
        <span aria-hidden="true">—</span>
        <span className="sr-only">Não atende</span>
      </td>
    );
  const warn = outside(day, limit);
  return (
    <td className={cx(warn && "is-warning")}>
      <strong>
        {formatTime(day.opens)}–{formatTime(day.closes)}
      </strong>
      {day.breakStart !== null && day.breakEnd !== null ? (
        <small>
          Pausa {formatTime(day.breakStart)}–{formatTime(day.breakEnd)}
        </small>
      ) : null}
      {warn ? (
        <small>{limit ? "Fora do funcionamento" : "Unidade fechada"}</small>
      ) : null}
    </td>
  );
}

function DentistWeekForm({
  unit,
  dentist,
  limits,
  defaultStep,
  onSaved,
}: {
  unit: Unit;
  dentist: UnitDentist;
  limits: Record<number, DayLimit>;
  defaultStep: number;
  onSaved: () => void;
}) {
  const [step, setStep] = useState(
    String(dentist.hours[0]?.step ?? defaultStep),
  );
  return (
    <WeekEditor
      label={"Expediente de " + dentist.name}
      days={dentist.hours}
      limits={limits}
      breaks
      submitLabel="Salvar expediente"
      onSubmit={async (days) => {
        await saveDentistWeek(dentist.dentistId, unit.id, {
          step: Number(step),
          days,
        });
        onSaved();
      }}
    >
      <Field
        label="Intervalo entre horários (min)"
        hint="De quanto em quanto tempo a agenda oferece um horário."
        required
      >
        {(control) => (
          <Input
            {...control}
            type="number"
            min={5}
            max={240}
            step={5}
            value={step}
            onChange={(event) => setStep(event.target.value)}
          />
        )}
      </Field>
    </WeekEditor>
  );
}

/**
 * Quem atende na unidade: uma linha por dentista e uma coluna por dia, com o
 * horário, a pausa e o alerta quando o expediente sai do funcionamento.
 */
export function UnitTeam({
  unit,
  limits,
  defaultStep,
  editable,
}: {
  unit: Unit;
  limits: Record<number, DayLimit>;
  defaultStep: number;
  editable: boolean;
}) {
  const caption = useId();
  const team = useUnitDentists("/units/" + unit.id);
  const [editing, setEditing] = useState<UnitDentist>();
  const [linking, setLinking] = useState(false);
  const [notice, setNotice] = useState<{ id: number; text: string }>();
  const dentists = useResource<Entity[]>(linking ? "/dentists" : null);
  const linked = new Set(team.data?.map((row) => row.dentistId));
  const open = Object.values(limits).some(Boolean);
  const done = (message: string) => {
    setNotice((last) => ({ id: (last?.id ?? 0) + 1, text: message }));
    team.reload();
  };

  return (
    <Section
      title="Quem atende"
      description="Os dias e horários de cada dentista nesta unidade. A agenda só oferece horários dentro do funcionamento."
      level={2}
      className="card"
      actions={
        editable ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setLinking(true)}
          >
            <Icon name="mais" />
            Vincular dentista
          </Button>
        ) : undefined
      }
    >
      {team.pending && !team.data ? (
        <SkeletonText lines={3} label="Carregando dentistas…" />
      ) : null}
      <Fault error={team.error} />
      {team.data && !team.data.length ? (
        <p className="muted">
          Nenhum dentista atende nesta unidade ainda.
          {editable ? " Use Vincular dentista para começar." : ""}
        </p>
      ) : null}
      {team.data?.length ? (
        <div
          className="tbl-wrap"
          role="region"
          aria-labelledby={caption}
          tabIndex={0}
        >
          <table className="tbl week-table">
            <caption id={caption} className="sr-only">
              Expediente dos dentistas em {unit.name}
            </caption>
            <thead>
              <tr>
                <th scope="col">Dentista</th>
                {weekdays.map(({ value, label }, index) => (
                  <th key={value} scope="col">
                    <abbr title={label}>{shortDays[index]}</abbr>
                  </th>
                ))}
                {editable ? (
                  <th scope="col">
                    <span className="sr-only">Ações</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {team.data.map((dentist) => (
                <tr key={dentist.dentistId}>
                  <th scope="row">
                    <span className="week-table-name">{dentist.name}</span>
                    {dentist.room ? <small>{dentist.room}</small> : null}
                    {dentist.state !== "active" ? (
                      <StatusBadge status={dentist.state} />
                    ) : null}
                  </th>
                  {weekdays.map(({ value }) => (
                    <DayCell
                      key={value}
                      day={dentist.hours.find(
                        (day) => String(day.weekday) === value,
                      )}
                      limit={limits[Number(value)]}
                    />
                  ))}
                  {editable ? (
                    <td className="r">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!open}
                        title={
                          open ? undefined : "Defina o funcionamento primeiro"
                        }
                        aria-label={"Editar expediente de " + dentist.name}
                        onClick={() => setEditing(dentist)}
                      >
                        <Icon name="editar" />
                        Editar
                      </Button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {team.data?.some((dentist) =>
        dentist.hours.some((day) => outside(day, limits[day.weekday])),
      ) ? (
        <p className="week-table-note">
          <Badge tone="warning">Atenção</Badge> Há dias fora do funcionamento da
          unidade. A agenda não oferece esses horários até o expediente ser
          ajustado.
        </p>
      ) : null}
      <FormDialog
        open={!!editing}
        onClose={() => setEditing(undefined)}
        title={editing ? `Expediente de ${editing.name}` : ""}
        description={`Em ${unit.name}. Marque os dias de atendimento; a pausa, como o almoço, fica fora da agenda.`}
      >
        {editing ? (
          <DentistWeekForm
            unit={unit}
            dentist={editing}
            limits={limits}
            defaultStep={defaultStep}
            onSaved={() => {
              setEditing(undefined);
              done("Expediente salvo.");
            }}
          />
        ) : null}
      </FormDialog>
      <FormDialog
        open={linking}
        onClose={() => setLinking(false)}
        title="Vincular dentista"
        description={`O dentista passa a atender em ${unit.name}. Depois, defina os dias e horários dele.`}
      >
        <Fault error={dentists.error} />
        <ActionForm
          fields={[
            field("dentist", "Dentista", {
              options: options(
                dentists.data?.filter((row) => !linked.has(row.id)),
              ),
              loading: dentists.pending,
              empty: "Todos os dentistas já atendem aqui.",
              required: true,
            }),
            field("room", "Sala", { hint: "Opcional." }),
          ]}
          label="Vincular dentista"
          onSubmit={async (data) => {
            await assignDentist(unit.id, text(data, "dentist"), {
              room: nullable(data, "room"),
            });
            setLinking(false);
            done("Dentista vinculado.");
          }}
        />
      </FormDialog>
      {notice ? (
        <Toast key={notice.id} onDone={() => setNotice(undefined)}>
          {notice.text}
        </Toast>
      ) : null}
    </Section>
  );
}
