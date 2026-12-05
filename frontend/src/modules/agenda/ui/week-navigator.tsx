"use client";

import { Button, Input } from "@/design-system";
import { shiftDay, weekOf } from "../model/schedule";

const title = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const label = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "full",
  timeZone: "UTC",
});
const weekday = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  timeZone: "UTC",
});
const utcDay = (day: string) => new Date(day + "T00:00:00Z");

export function WeekNavigator({
  day,
  today,
  onChange,
}: {
  day: string;
  today: string;
  onChange: (day: string) => void;
}) {
  return (
    <div className="week-navigator">
      <div className="week-toolbar">
        <p className="week-title" aria-live="polite">
          {title.format(utcDay(day))}
        </p>
        <div className="actions">
          <Button
            variant="secondary"
            aria-label="Semana anterior"
            onClick={() => onChange(shiftDay(day, -7))}
          >
            ‹
          </Button>
          <Button variant="secondary" onClick={() => onChange(today)}>
            Hoje
          </Button>
          <Button
            variant="secondary"
            aria-label="Próxima semana"
            onClick={() => onChange(shiftDay(day, 7))}
          >
            ›
          </Button>
        </div>
      </div>
      <div className="week-days" role="group" aria-label="Dias da semana">
        {weekOf(day).map((date) => (
          <Button
            key={date}
            variant="secondary"
            aria-label={label.format(utcDay(date))}
            aria-current={date === today ? "date" : undefined}
            aria-pressed={date === day}
            onClick={() => onChange(date)}
          >
            <span>{weekday.format(utcDay(date))}</span>
            <strong>{date.slice(-2)}</strong>
          </Button>
        ))}
      </div>
      <label className="week-date-field">
        Dia da agenda
        <Input
          type="date"
          required
          value={day}
          onChange={(event) => {
            if (event.target.value) onChange(event.target.value);
          }}
        />
      </label>
    </div>
  );
}
