export const money = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    value,
  );
export function dayAt(zone: string, date = new Date()) {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: zone,
  }).formatToParts(date);
  const part = (name: Intl.DateTimeFormatPartTypes) =>
    parts.find(({ type }) => type === name)?.value;
  return [part("year"), part("month"), part("day")].join("-");
}
export const dateTime = (value: string, zone: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: zone,
  }).format(new Date(value));
export function instantAt(value: string, zone: string) {
  const target = Date.parse(
    value + (value.length === 10 ? "T00:00:00Z" : ":00Z"),
  );
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  let instant = target;
  for (let index = 0; index < 3; index++) {
    const parts = formatter.formatToParts(instant);
    const part = (key: Intl.DateTimeFormatPartTypes) =>
      Number(parts.find(({ type }) => type === key)?.value);
    const wallTime = Date.UTC(
      part("year"),
      part("month") - 1,
      part("day"),
      part("hour"),
      part("minute"),
    );
    if (wallTime === target) return new Date(instant).toISOString();
    instant += target - wallTime;
  }
  throw new Error("O horário informado não existe no fuso da clínica.");
}
