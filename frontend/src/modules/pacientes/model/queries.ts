import { instantAt } from "@/shared/lib";

export function patientListQuery(
  search: string,
  offset: number,
  dentist: string,
) {
  if (search)
    return {
      path: "/patients/search",
      body: { search, offset, dentistId: dentist || null },
    };
  const query = new URLSearchParams({ offset: String(offset) });
  if (dentist) query.set("dentistId", dentist);
  return { path: "/patients?" + query };
}

export function patientHistoryQuery(
  patientId: string,
  day: string,
  zone: string,
) {
  const end = new Date(day + "T00:00:00Z");
  if (Number.isNaN(end.getTime())) return null;
  end.setUTCDate(end.getUTCDate() + 1);
  return (
    "/appointments?" +
    new URLSearchParams({
      patientId,
      from: instantAt(day, zone),
      until: instantAt(end.toISOString().slice(0, 10), zone),
    })
  );
}
