"use client";

import { type FormEvent, type ReactNode, useState } from "react";
import { Button, Checkbox, Fault, FormLayout, Input } from "@/design-system";
import { timeToMinutes } from "@/shared/lib";
import { formatTime, weekdays } from "./schedule";

/** Um dia de expediente, em minutos desde a meia-noite. */
export type WeekDay = {
  weekday: number;
  opens: number;
  closes: number;
  breakStart?: number | null;
  breakEnd?: number | null;
};
/** Limite de um dia: o horário permitido, ou null quando o dia está fechado. */
export type DayLimit = { opens: number; closes: number } | null;

type Draft = {
  on: boolean;
  opens: string;
  closes: string;
  breakStart: string;
  breakEnd: string;
};

const clock = (minutes?: number | null) =>
  minutes === null || minutes === undefined ? "" : formatTime(minutes);

function draft(
  days: WeekDay[],
  limits?: Record<number, DayLimit>,
): Record<string, Draft> {
  return Object.fromEntries(
    weekdays.map(({ value }) => {
      const saved = days.find((day) => String(day.weekday) === value);
      const limit = limits?.[Number(value)];
      return [
        value,
        {
          on: Boolean(saved),
          opens: clock(saved?.opens ?? limit?.opens ?? 480),
          closes: clock(saved?.closes ?? limit?.closes ?? 1080),
          breakStart: clock(saved?.breakStart),
          breakEnd: clock(saved?.breakEnd),
        },
      ];
    }),
  );
}

/** Converte e confere um dia marcado; devolve o dia ou a mensagem do problema. */
function check(
  label: string,
  day: Draft,
  limit: DayLimit | undefined,
): Omit<WeekDay, "weekday"> | string {
  const opens = timeToMinutes(day.opens);
  const closes = timeToMinutes(day.closes);
  if (!day.opens || !day.closes || closes <= opens)
    return `${label}: o fim deve ser depois do início.`;
  if (limit === null) return `${label}: a unidade está fechada neste dia.`;
  if (limit && (opens < limit.opens || closes > limit.closes))
    return `${label}: fique entre ${formatTime(limit.opens)} e ${formatTime(limit.closes)}, o funcionamento da unidade.`;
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

/**
 * Semana de trabalho em uma grade de sete dias: marca os dias, o início e o fim
 * de cada um e, com `breaks`, uma pausa opcional. Com `limits`, os dias fechados
 * ficam indisponíveis e os horários precisam caber no limite de cada dia.
 * Salva a semana inteira de uma vez; dias desmarcados ficam sem expediente.
 */
export function WeekEditor({
  label,
  days,
  breaks = false,
  limits,
  submitLabel,
  children,
  onSubmit,
}: {
  label: string;
  days: WeekDay[];
  breaks?: boolean;
  limits?: Record<number, DayLimit>;
  submitLabel: string;
  /** Campos extras, acima da grade. */
  children?: ReactNode;
  onSubmit: (days: WeekDay[]) => Promise<void>;
}) {
  const [week, setWeek] = useState(() => draft(days, limits));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error>();
  const first = weekdays.find(({ value }) => week[value].on);
  const change = (weekday: string, patch: Partial<Draft>) =>
    setWeek((current) => ({
      ...current,
      [weekday]: { ...current[weekday], ...patch },
    }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    const chosen: WeekDay[] = [];
    for (const { value, label: name } of weekdays) {
      if (!week[value].on) continue;
      const day = check(name, week[value], limits?.[Number(value)]);
      if (typeof day === "string") return setError(new Error(day));
      chosen.push({
        weekday: Number(value),
        ...day,
        ...(breaks ? {} : { breakStart: undefined, breakEnd: undefined }),
      });
    }
    setPending(true);
    try {
      await onSubmit(chosen);
    } catch (failure) {
      setError(failure instanceof Error ? failure : new Error(String(failure)));
    } finally {
      setPending(false);
    }
  }

  return (
    <FormLayout
      label={label}
      className="action-form week-form"
      onSubmit={submit}
      busy={pending}
      disabled={pending}
      extra={
        <>
          <div
            className={breaks ? "week" : "week week-simple"}
            role="group"
            aria-label="Dias da semana"
          >
            <div className="week-head" aria-hidden="true">
              <span>Dia</span>
              <span>Início</span>
              <span>Fim</span>
              {breaks ? <span>Pausa (opcional)</span> : null}
            </div>
            {weekdays.map(({ value, label: name }) => {
              const day = week[value];
              const limit = limits?.[Number(value)];
              const closed = limit === null;
              // "na segunda", mas "no sábado" e "no domingo".
              const lower =
                (Number(value) >= 6 ? "no " : "na ") + name.toLowerCase();
              return (
                <div
                  key={value}
                  className={day.on ? "week-day" : "week-day is-off"}
                  role="group"
                  aria-label={name}
                >
                  <Checkbox
                    label={name}
                    checked={day.on}
                    disabled={closed && !day.on}
                    onChange={(event) =>
                      change(value, { on: event.target.checked })
                    }
                  />
                  {day.on ? (
                    <>
                      <Input
                        type="time"
                        aria-label={"Início " + lower}
                        required
                        min={limit ? clock(limit.opens) : undefined}
                        max={limit ? clock(limit.closes) : undefined}
                        value={day.opens}
                        onChange={(event) =>
                          change(value, { opens: event.target.value })
                        }
                      />
                      <Input
                        type="time"
                        aria-label={"Fim " + lower}
                        required
                        min={limit ? clock(limit.opens) : undefined}
                        max={limit ? clock(limit.closes) : undefined}
                        value={day.closes}
                        onChange={(event) =>
                          change(value, { closes: event.target.value })
                        }
                      />
                      {breaks ? (
                        <span className="week-break">
                          <span className="week-break-label" aria-hidden="true">
                            Pausa
                          </span>
                          <Input
                            type="time"
                            aria-label={"Início da pausa " + lower}
                            value={day.breakStart}
                            onChange={(event) =>
                              change(value, { breakStart: event.target.value })
                            }
                          />
                          <span aria-hidden="true">–</span>
                          <Input
                            type="time"
                            aria-label={"Fim da pausa " + lower}
                            value={day.breakEnd}
                            onChange={(event) =>
                              change(value, { breakEnd: event.target.value })
                            }
                          />
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <span className="week-off">
                      {closed
                        ? "Unidade fechada"
                        : limit
                          ? `Unidade aberta das ${clock(limit.opens)} às ${clock(limit.closes)}`
                          : "Fechado"}
                    </span>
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
                setWeek((current) =>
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
          {submitLabel}
        </Button>
      }
    >
      {children}
    </FormLayout>
  );
}
