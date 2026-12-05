"use client";

import type { CSSProperties } from "react";
import { statusTones } from "@/design-system";
import type { Visit } from "@/shared/api";
import { statuses } from "@/shared/lib";

const hourHeight = 56;

function minutesIn(value: string | Date, zone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: zone,
  }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((item) => item.type === type)?.value);
  return part("hour") * 60 + part("minute");
}

/** Distribui consultas sobrepostas em faixas lado a lado. */
function lanes(rows: Array<{ start: number; end: number }>) {
  const ends: number[] = [];
  return rows.map((row) => {
    let lane = ends.findIndex((end) => end <= row.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = row.end;
    return lane;
  });
}

/**
 * Grade do dia: horas à esquerda, consultas em blocos pastel por estado e a
 * linha do horário atual em menta quando o dia é hoje.
 */
export function DayGrid({
  visits,
  zone,
  isToday,
  onSelect,
}: {
  visits: Visit[];
  zone: string;
  isToday: boolean;
  onSelect: (visit: Visit) => void;
}) {
  const time = new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: zone,
  });
  const rows = [...visits]
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map((visit) => {
      const start = minutesIn(visit.start, zone);
      const end = Math.max(start + 15, minutesIn(visit.end, zone) || 1440);
      return { visit, start, end };
    });
  const placed = lanes(rows);
  const width = Math.max(1, ...placed.map((lane) => lane + 1));
  const first = Math.min(8, ...rows.map(({ start }) => Math.floor(start / 60)));
  const last = Math.max(18, ...rows.map(({ end }) => Math.ceil(end / 60)));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const now = minutesIn(new Date(), zone);
  const top = (minutes: number) => ((minutes - first * 60) / 60) * hourHeight;
  return (
    <div className="day-grid">
      <div
        className="day-grid-body"
        style={
          {
            "--hours": hours.length,
            "--hour-h": hourHeight + "px",
          } as CSSProperties
        }
      >
        <ol className="day-grid-hours" aria-hidden="true">
          {hours.map((hour) => (
            <li key={hour}>{String(hour).padStart(2, "0")}:00</li>
          ))}
        </ol>
        <ul className="day-grid-events">
          {rows.map(({ visit, start, end }, index) => (
            <li
              key={visit.id}
              className={
                "ev ev-" +
                (statusTones[visit.status] ?? "neutral") +
                (visit.status === "cancelled" ? " ev-cancelled" : "")
              }
              style={
                {
                  "--i": index,
                  top: top(start) + "px",
                  height:
                    Math.max(40, ((end - start) / 60) * hourHeight - 4) + "px",
                  left: `calc(${(placed[index] / width) * 100}% + 4px)`,
                  width: `calc(${100 / width}% - 8px)`,
                } as CSSProperties
              }
            >
              <button type="button" onClick={() => onSelect(visit)}>
                {visit.patientName}
              </button>
              <span>
                <time dateTime={visit.start}>
                  {time.format(new Date(visit.start))}
                </time>{" "}
                {visit.procedureName}, {visit.dentistName}
              </span>
              <span className="sr-only">
                Situação: {statuses[visit.status] ?? visit.status}
              </span>
            </li>
          ))}
        </ul>
        {isToday && now >= first * 60 && now <= last * 60 ? (
          <div
            className="now-line"
            style={{ top: top(now) + "px" }}
            aria-hidden="true"
          />
        ) : null}
      </div>
      <ul className="day-grid-legend" aria-label="Legenda das situações">
        {["scheduled", "confirmed", "completed", "absent", "cancelled"].map(
          (code) => (
            <li key={code} className={"legend-" + statusTones[code]}>
              {statuses[code]}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
