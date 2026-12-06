"use client";

import { type FormEvent, useState } from "react";
import {
  Button,
  Checkbox,
  Combobox,
  Fault,
  Field,
  FormLayout,
  Input,
} from "@/design-system";
import type { ApiSchema } from "@/shared/api";
import { formatTime, type Option, weekdays } from "@/shared/forms";
import { timeToMinutes } from "@/shared/lib";
import { saveDentistWeek } from "../api/dentists";

type Hours = ApiSchema<"DentistHours">;
type Day = {
  on: boolean;
  opens: string;
  closes: string;
  breakStart: string;
  breakEnd: string;
};

const clock = (minutes?: number | null) =>
  minutes === null || minutes === undefined ? "" : formatTime(minutes);
const blank: Day = {
  on: false,
  opens: "08:00",
  closes: "18:00",
  breakStart: "",
  breakEnd: "",
};

function week(hours: Hours[]): Record<string, Day> {
  return Object.fromEntries(
    weekdays.map(({ value }) => {
      const saved = hours.find((hour) => String(hour.weekday) === value);
      return [
        value,
        saved
          ? {
              on: true,
              opens: clock(saved.opens),
              closes: clock(saved.closes),
              breakStart: clock(saved.breakStart),
              breakEnd: clock(saved.breakEnd),
            }
          : blank,
      ];
    }),
  );
}

/** Converte e confere um dia marcado; devolve a mensagem do problema. */
function payload(label: string, day: Day) {
  const opens = timeToMinutes(day.opens);
  const closes = timeToMinutes(day.closes);
  if (!day.opens || !day.closes || closes <= opens)
    return `${label}: o fim do expediente deve ser depois do início.`;
  if (!day.breakStart && !day.breakEnd)
    return { opens, closes, breakStart: null, breakEnd: null };
  if (!day.breakStart || !day.breakEnd)
    return `${label}: informe o início e o fim da pausa.`;
  const breakStart = timeToMinutes(day.breakStart);
  const breakEnd = timeToMinutes(day.breakEnd);
  if (breakStart <= opens || breakEnd <= breakStart || breakEnd >= closes)
    return `${label}: a pausa deve começar e terminar dentro do expediente.`;
  return { opens, closes, breakStart, breakEnd };
}

/** Resumo da semana de cada unidade, no detalhe do dentista. */
export function WeekSummary({
  hours,
  units,
}: {
  hours: Hours[];
  units: Option[];
}) {
  if (!units.length)
    return (
      <p className="muted">Vincule uma unidade para definir o expediente.</p>
    );
  return (
    <div className="week-summary">
      {units.map((unit) => {
        const own = hours.filter((hour) => hour.unitId === unit.value);
        return (
          <section key={unit.value} aria-label={"Expediente em " + unit.label}>
            <h4>{unit.label}</h4>
            {own.length ? (
              <dl>
                {weekdays.map(({ value, label }) => {
                  const day = own.find(
                    (hour) => String(hour.weekday) === value,
                  );
                  return (
                    <div key={value} className={day ? undefined : "is-off"}>
                      <dt>{label}</dt>
                      <dd>
                        {day ? (
                          <>
                            {formatTime(day.opens)} – {formatTime(day.closes)}
                            {day.breakStart !== null &&
                            day.breakStart !== undefined ? (
                              <small>
                                Pausa {clock(day.breakStart)} –{" "}
                                {clock(day.breakEnd)}
                              </small>
                            ) : null}
                          </>
                        ) : (
                          "Não atende"
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            ) : (
              <p className="muted">Sem expediente nesta unidade.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

function WeekForm({
  path,
  unit,
  hours,
  onSaved,
}: {
  path: string;
  unit: string;
  hours: Hours[];
  onSaved: () => void;
}) {
  const [days, setDays] = useState(() => week(hours));
  const [step, setStep] = useState(String(hours[0]?.step ?? 30));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error>();
  const first = weekdays.find(({ value }) => days[value].on);
  const change = (weekday: string, patch: Partial<Day>) =>
    setDays((current) => ({
      ...current,
      [weekday]: { ...current[weekday], ...patch },
    }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    const chosen = [];
    for (const { value, label } of weekdays) {
      if (!days[value].on) continue;
      const day = payload(label, days[value]);
      if (typeof day === "string") return setError(new Error(day));
      chosen.push({ weekday: Number(value), ...day });
    }
    setPending(true);
    try {
      await saveDentistWeek(path, unit, { step: Number(step), days: chosen });
      onSaved();
    } catch (failure) {
      setError(failure instanceof Error ? failure : new Error(String(failure)));
    } finally {
      setPending(false);
    }
  }

  return (
    <FormLayout
      label="Expediente"
      className="action-form week-form"
      onSubmit={submit}
      busy={pending}
      disabled={pending}
      extra={
        <>
          <div className="week" role="group" aria-label="Dias da semana">
            <div className="week-head" aria-hidden="true">
              <span>Dia</span>
              <span>Início</span>
              <span>Fim</span>
              <span>Pausa (opcional)</span>
            </div>
            {weekdays.map(({ value, label }) => {
              const day = days[value];
              const name = label.toLowerCase();
              return (
                <div
                  key={value}
                  className={day.on ? "week-day" : "week-day is-off"}
                  role="group"
                  aria-label={label}
                >
                  <Checkbox
                    label={label}
                    checked={day.on}
                    onChange={(event) =>
                      change(value, { on: event.target.checked })
                    }
                  />
                  {day.on ? (
                    <>
                      <Input
                        type="time"
                        aria-label={"Início na " + name}
                        required
                        value={day.opens}
                        onChange={(event) =>
                          change(value, { opens: event.target.value })
                        }
                      />
                      <Input
                        type="time"
                        aria-label={"Fim na " + name}
                        required
                        value={day.closes}
                        onChange={(event) =>
                          change(value, { closes: event.target.value })
                        }
                      />
                      <span className="week-break">
                        <span className="week-break-label" aria-hidden="true">
                          Pausa
                        </span>
                        <Input
                          type="time"
                          aria-label={"Início da pausa na " + name}
                          value={day.breakStart}
                          onChange={(event) =>
                            change(value, { breakStart: event.target.value })
                          }
                        />
                        <span aria-hidden="true">–</span>
                        <Input
                          type="time"
                          aria-label={"Fim da pausa na " + name}
                          value={day.breakEnd}
                          onChange={(event) =>
                            change(value, { breakEnd: event.target.value })
                          }
                        />
                      </span>
                    </>
                  ) : (
                    <span className="week-off">Não atende</span>
                  )}
                </div>
              );
            })}
          </div>
          {first ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="week-copy"
              onClick={() =>
                setDays((current) =>
                  Object.fromEntries(
                    Object.entries(current).map(([key, day]) => [
                      key,
                      day.on ? { ...current[first.value] } : day,
                    ]),
                  ),
                )
              }
            >
              Repetir {first.label.toLowerCase()} nos outros dias marcados
            </Button>
          ) : null}
          <Fault error={error} />
        </>
      }
      actions={
        <Button type="submit" loading={pending} loadingLabel="Salvando…">
          Salvar expediente
        </Button>
      }
    >
      <Field label="Intervalo entre horários (min)" required>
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
    </FormLayout>
  );
}

/**
 * Semana de trabalho do dentista em uma unidade: marca os dias de atendimento,
 * o início e o fim de cada um e, se houver, a pausa. Salva a semana inteira de
 * uma vez; dias desmarcados ficam sem expediente.
 */
export function DentistWeek({
  path,
  hours,
  units,
  onSaved,
}: {
  path: string;
  hours: Hours[];
  units: Option[];
  onSaved: () => void;
}) {
  const [unit, setUnit] = useState(units[0]?.value ?? "");
  return (
    <>
      {units.length > 1 ? (
        <Field label="Unidade" required>
          {(control) => (
            <Combobox
              {...control}
              value={unit}
              onChange={setUnit}
              options={units}
            />
          )}
        </Field>
      ) : null}
      {unit ? (
        <WeekForm
          key={unit}
          path={path}
          unit={unit}
          hours={hours.filter((hour) => hour.unitId === unit)}
          onSaved={onSaved}
        />
      ) : null}
    </>
  );
}
