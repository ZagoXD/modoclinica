import assert from "node:assert/strict";
import { test } from "./support.mjs";
import { vi } from "vitest";
import {
  ApiError,
  api,
  readPublicClinicSite,
} from "../src/shared/api/client.ts";
import { dateTime, dayAt, instantAt, money } from "../src/shared/lib/format.ts";

test("CT-01 leitura usa o proxy, a sessão de mesma origem e o cache desabilitado", async (t) => {
  const result = { version: "v1" };
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json(result),
  );
  const signal = new AbortController().signal;
  assert.deepEqual(await api("/version", "GET", undefined, signal), result);
  assert.deepEqual(fetch.mock.calls[0].arguments, [
    "/api/v1/version",
    {
      method: "GET",
      body: undefined,
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      signal,
    },
  ]);
});

test("DOM-03 projeção pública usa transporte interno permitido e sem cookies", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url) =>
    url.pathname.endsWith("clinica-a.example.test")
      ? Response.json({ hostname: "clinica-a.example.test" })
      : new Response(null, { status: 404 }),
  );
  try {
    vi.stubEnv("INTERNAL_API_URL", undefined);
    assert.deepEqual(await readPublicClinicSite("clinica-a.example.test"), {
      hostname: "clinica-a.example.test",
      indexable: false,
    });
    assert.equal(
      fetch.mock.calls[0].arguments[0].origin,
      "http://localhost:8080",
    );
    assert.equal(fetch.mock.calls[0].arguments[1].headers, undefined);
    assert.equal(fetch.mock.calls[0].arguments[1].redirect, "error");
    vi.stubEnv("INTERNAL_API_URL", "https://api:8443");
    assert.equal(await readPublicClinicSite("unknown.example.test"), null);
    assert.equal(fetch.mock.calls[1].arguments[0].origin, "https://api:8443");
    vi.stubEnv("INTERNAL_API_URL", "https://external.example.test");
    assert.equal(await readPublicClinicSite("unknown.example.test"), null);
    assert.equal(fetch.mock.callCount(), 2);
  } finally {
    vi.unstubAllEnvs();
  }
});

for (const method of ["POST", "PUT", "DELETE"]) {
  test(`CT-01 ${method} com resposta 204 preserva o contrato de mutação`, async (t) => {
    const fetch = t.mock.method(
      globalThis,
      "fetch",
      async () => new Response(null, { status: 204 }),
    );
    const payload =
      method === "DELETE" ? undefined : { name: "Consulta de teste" };
    assert.equal(await api("/recurso", method, payload), undefined);
    const [, request] = fetch.mock.calls[0].arguments;
    assert.equal(request.method, method);
    assert.equal(request.headers["X-Odonto-Request"], "1");
    assert.equal(
      request.body,
      payload === undefined ? undefined : JSON.stringify(payload),
    );
    assert.equal(
      request.headers["Content-Type"],
      payload === undefined ? undefined : "application/json",
    );
  });
}

test("ID-11 recuperação aceita resposta neutra 202 sem corpo", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 202 }),
  );
  assert.equal(
    await api("/auth/recover", "POST", { email: "qa@example.test" }),
    undefined,
  );
});

for (const problem of [
  {
    status: 401,
    details: { title: "Sessão expirada", code: "unauthenticated" },
  },
  { status: 403, details: { title: "Acesso restrito", code: "forbidden" } },
  {
    status: 404,
    details: { title: "Registro fora do escopo", code: "not_found" },
  },
  {
    status: 409,
    details: {
      title: "Horário ocupado",
      code: "slot_unavailable",
      alternatives: [{ start: "2026-12-05T11:00:00Z" }],
    },
  },
  {
    status: 409,
    details: {
      title: "Valor atualizado",
      code: "quote_changed",
      quote: { key: "nova", amount: 75.5 },
    },
  },
]) {
  test(`CT-01 mantém Problem Details para ${problem.details.code}`, async (t) => {
    t.mock.method(globalThis, "fetch", async () =>
      Response.json(problem.details, { status: problem.status }),
    );
    await assert.rejects(api("/appointments"), (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, problem.status);
      assert.equal(error.message, problem.details.title);
      assert.deepEqual(error.details, problem.details);
      return true;
    });
  });
}

test("CT-01 converte falha sem JSON em erro acionável", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("Service unavailable", { status: 502 }),
  );
  await assert.rejects(api("/appointments"), {
    name: "Error",
    message: "Não foi possível concluir a operação.",
    status: 502,
  });
});

for (const [zone, instant, expected] of [
  ["America/Sao_Paulo", "2026-12-04T02:59:00Z", "2026-12-03"],
  ["America/Sao_Paulo", "2026-12-04T03:00:00Z", "2026-12-04"],
  ["America/Manaus", "2026-12-04T03:59:00Z", "2026-12-03"],
  ["America/Manaus", "2026-12-04T04:00:00Z", "2026-12-04"],
  ["UTC", "2026-12-04T00:00:00Z", "2026-12-04"],
]) {
  test(`UI-04 calcula a data civil em ${zone} para ${instant}`, () => {
    assert.equal(dayAt(zone, new Date(instant)), expected);
  });
}

for (const [input, zone, expected] of [
  ["2026-12-04", "America/Sao_Paulo", "2026-12-04T03:00:00.000Z"],
  ["2026-12-04T08:30", "America/Manaus", "2026-12-04T12:30:00.000Z"],
  ["2026-12-31T23:50", "America/Sao_Paulo", "2027-01-01T02:50:00.000Z"],
  ["2026-12-04T18:45", "UTC", "2026-12-04T18:45:00.000Z"],
]) {
  test(`UI-04 converte ${input} de ${zone} para UTC`, () => {
    assert.equal(instantAt(input, zone), expected);
  });
}

test("UI-04 rejeita horário que não existe durante avanço do relógio", () => {
  assert.throws(
    () => instantAt("2026-03-08T02:30", "America/New_York"),
    /não existe/,
  );
});

test("UI-04 exibe tarifa zero e precisão em BRL", () => {
  assert.equal(money(0).replace(/\s/g, " "), "R$ 0,00");
  assert.equal(money(1234.56).replace(/\s/g, " "), "R$ 1.234,56");
});

test("UI-04 exibe data e hora no fuso da clínica", () => {
  assert.equal(
    dateTime("2026-03-10T13:30:00Z", "America/Sao_Paulo"),
    "10/03/2026, 10:30",
  );
  assert.equal(
    dateTime("2026-03-10T13:30:00Z", "America/Manaus"),
    "10/03/2026, 09:30",
  );
});
