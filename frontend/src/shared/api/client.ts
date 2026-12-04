import type { Id, Quote, Slot } from "./types";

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
  const response = await fetch("/api/v1" + route, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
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
