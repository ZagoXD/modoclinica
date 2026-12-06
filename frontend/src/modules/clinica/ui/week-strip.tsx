import { Skeleton } from "@/design-system";
import { cx } from "@/shared/lib";
import { formatTime, weekdays } from "@/shared/forms";
import { shortDays } from "../model/unit";

type Day = { weekday: number; opens: number | null; closes: number | null };

/** Os sete dias lado a lado, com o horário ou "Fechada". */
export function WeekStrip({
  days,
  compact = false,
  label = "Funcionamento semanal",
}: {
  days: Day[];
  compact?: boolean;
  label?: string;
}) {
  return (
    <ol
      className={cx("week-strip", compact && "is-compact")}
      aria-label={label}
    >
      {weekdays.map(({ value, label: name }, index) => {
        const day = days.find((row) => String(row.weekday) === value);
        const hours =
          day && day.opens !== null && day.closes !== null
            ? [formatTime(day.opens), formatTime(day.closes)]
            : null;
        return (
          <li
            key={value}
            className={hours ? undefined : "is-closed"}
            aria-label={
              name + (hours ? `, ${hours[0]} às ${hours[1]}` : ", fechada")
            }
          >
            <span className="week-strip-day" aria-hidden="true">
              {shortDays[index]}
            </span>
            <span className="week-strip-hours" aria-hidden="true">
              {hours ? (
                <>
                  <span>{hours[0]}</span>
                  <span>{hours[1]}</span>
                </>
              ) : compact ? (
                "—"
              ) : (
                "Fechada"
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A faixa da semana em espera, com os sete dias no lugar. Decorativa. */
export function WeekStripSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={cx("week-strip week-strip-skeleton", compact && "is-compact")}
      aria-hidden="true"
    >
      {shortDays.map((day) => (
        <Skeleton key={day} height={compact ? "3.5rem" : "4.75rem"} />
      ))}
    </div>
  );
}
