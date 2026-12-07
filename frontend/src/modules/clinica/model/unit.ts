import type { ApiSchema, Unit } from "@/shared/api";
import { checked, type DayLimit, field, text } from "@/shared/forms";
import { contactFields, contactPayload } from "./contact";

export type UnitDentist = ApiSchema<"UnitDentist">;
type Weekly = ApiSchema<"UnitCalendarView">["weekly"];

export const unitFields = (row?: Unit) => [
  field("code", "Código da unidade", { initial: row?.code, required: true }),
  field("name", "Nome da unidade", { initial: row?.name, required: true }),
  ...contactFields(row, true),
  field("active", "Unidade ativa", {
    type: "checkbox",
    initial: row?.active ?? true,
  }),
];

export const unitPayload = (data: FormData) => ({
  code: text(data, "code"),
  name: text(data, "name"),
  ...contactPayload(data),
  active: checked(data, "active"),
});

/** Funcionamento de cada dia da semana; null quando a unidade fecha. */
export function unitLimits(weekly: Weekly = []): Record<number, DayLimit> {
  return Object.fromEntries(
    [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
      const day = weekly.find((row) => row.weekday === weekday);
      return [
        weekday,
        day && day.opens !== null && day.closes !== null
          ? { opens: day.opens, closes: day.closes }
          : null,
      ];
    }),
  );
}

export const shortDays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

const longDate = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Data da API (AAAA-MM-DD) por extenso, sem deslocar o dia pelo fuso. */
export const formatDay = (day: string) =>
  longDate.format(new Date(day + "T00:00:00Z"));

/** Hoje no relógio do navegador, como AAAA-MM-DD. */
export const today = () => new Date().toLocaleDateString("sv-SE");
