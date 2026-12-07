"use client";

import Link from "next/link";
import { Icon } from "@/design-system";
import type { ApiSchema } from "@/shared/api";
import { formatTime, type Option, weekdays } from "@/shared/forms";

type Hours = ApiSchema<"DentistHours">;

/**
 * Semana do dentista em cada unidade. O expediente se edita na página da
 * unidade, junto do funcionamento dela; aqui fica o resumo com o caminho.
 */
export function WeekSummary({
  hours,
  units,
  editable,
}: {
  hours: Hours[];
  units: (Option & { room?: string | null })[];
  editable: boolean;
}) {
  if (!units.length)
    return (
      <p className="muted">
        Vincule uma unidade para definir onde e quando o dentista atende.
      </p>
    );
  return (
    <div className="week-summary">
      {units.map((unit) => {
        const own = hours.filter((hour) => hour.unitId === unit.value);
        return (
          <section key={unit.value} aria-label={"Expediente em " + unit.label}>
            <header>
              <h4>
                {unit.label}
                {unit.room ? <small>{unit.room}</small> : null}
              </h4>
              <Link
                className="btn btn-ghost btn-sm"
                href={"/configuracoes/unidades/" + unit.value}
              >
                <Icon name="horario" />
                {editable ? "Editar na unidade" : "Ver na unidade"}
              </Link>
            </header>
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
                            day.breakEnd !== null ? (
                              <small>
                                Pausa {formatTime(day.breakStart)} –{" "}
                                {formatTime(day.breakEnd)}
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
