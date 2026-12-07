import type { ApiSchema, Id, Quote, Slot } from "./types";

const publicSiteOrigins = new Set([
  "http://api:8080",
  "https://api:8443",
  "http://localhost:8080",
]);

export async function readPublicClinicSite(hostname: string) {
  const origin = process.env.INTERNAL_API_URL ?? "http://localhost:8080";
  if (!publicSiteOrigins.has(origin)) return null;
  const resource = new URL(
    "/api/v1/public/clinic-sites/" + encodeURIComponent(hostname),
    origin,
  );
  try {
    const response = await fetch(resource, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const site = (await response.json()) as ApiSchema<"PublishedClinicSite">;
    if (site.hostname !== hostname) return null;
    return {
      ...site,
      indexable: response.headers.get("X-Modo-Site-Indexable") === "true",
    };
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly details: {
      title?: string;
      code?: string;
      alternatives?: Slot[];
      quote?: Quote;
      patientId?: Id;
    },
  ) {
    super(details.title ?? "Não foi possível concluir a operação.");
  }
}

export async function api<T>(
  route: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const multipart = body instanceof FormData;
  const response = await fetch("/api/v1" + route, {
    method,
    body: multipart
      ? body
      : body === undefined
        ? undefined
        : JSON.stringify(body),
    headers: {
      Accept: "application/json",
      ...(body === undefined || multipart
        ? {}
        : { "Content-Type": "application/json" }),
      ...(method === "GET" ? {} : { "X-Odonto-Request": "1" }),
    },
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  const data =
    response.status === 204
      ? undefined
      : await response.json().catch(() => undefined);
  if (!response.ok) throw new ApiError(response.status, data ?? {});
  return data as T;
}
