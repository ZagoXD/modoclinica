"use client";

import { Button, Icon, IconButton, Input } from "@/design-system";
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
        <div className="week-controls">
          <Button variant="secondary" size="sm" onClick={() => onChange(today)}>
            Hoje
          </Button>
          <IconButton
            label="Semana anterior"
            size="sm"
            onClick={() => onChange(shiftDay(day, -7))}
          >
            <Icon name="anterior" />
          </IconButton>
          <IconButton
            label="Próxima semana"
            size="sm"
            onClick={() => onChange(shiftDay(day, 7))}
          >
            <Icon name="proximo" />
          </IconButton>
          <p className="week-title" aria-live="polite">
            {title.format(utcDay(day))}
          </p>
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
      <div className="week-days" role="group" aria-label="Dias da semana">
        {weekOf(day).map((date) => (
          <button
            key={date}
            type="button"
            className="week-day"
            aria-label={label.format(utcDay(date))}
            aria-current={date === today ? "date" : undefined}
            aria-pressed={date === day}
            onClick={() => onChange(date)}
          >
            <span>{weekday.format(utcDay(date)).replace(".", "")}</span>
            <b>{Number(date.slice(-2))}</b>
          </button>
        ))}
      </div>
    </div>
  );
}
