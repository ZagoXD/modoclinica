import { timeToMinutes } from "@/shared/lib";
import { choices, field } from "./fields";
import { text } from "./form-data";

export const weekdays = choices({
  1: "Segunda",
  2: "Terça",
  3: "Quarta",
  4: "Quinta",
  5: "Sexta",
  6: "Sábado",
  7: "Domingo",
});
export const formatTime = (minutes: number | null) =>
  minutes === null
    ? "Fechado"
    : String(Math.floor(minutes / 60)).padStart(2, "0") +
      ":" +
      String(minutes % 60).padStart(2, "0");
export const range = [
  { ...field("opens", "Abre", { type: "time" }) },
  { ...field("closes", "Fecha", { type: "time" }) },
];
export const rangePayload = (data: FormData) => ({
  opens: text(data, "opens") ? timeToMinutes(text(data, "opens")) : null,
  closes: text(data, "closes") ? timeToMinutes(text(data, "closes")) : null,
});
export const numeric = (key: string, label: string, initial: number, min = 0) =>
  field(key, label, { type: "number", required: true, initial, min });

export type Hours = { opens: number | null; closes: number | null };
