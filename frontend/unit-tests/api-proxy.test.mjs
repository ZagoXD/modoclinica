import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { vi } from "vitest";
import { test } from "./support.mjs";
import { GET, POST, PUT, DELETE } from "../src/app/api/v1/[...path]/route.ts";

const origin = "http://clinic.example.test";
const params = (path) => ({ params: Promise.resolve({ path }) });

test("COM-02 só aceita comprovantes maiores na rota de documentação", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ state: "checking" }),
  );
  const order = "cc916ea0-a91e-48fa-8e1b-cf668ae8fc53";
  const endpoint = ["clinic", "whatsapp", "line-orders", order, "regulatory"];
  const body = "a".repeat(300 * 1024);
  const upload = await POST(request("POST", { body }), params(endpoint));
  assert.equal(upload.status, 200);
  assert.equal(fetch.mock.calls[0].arguments[1].body.length, body.length);
  assert.equal(
    (await POST(request("POST", { body }), params(["patients"]))).status,
    413,
  );
  assert.equal(
    (
      await POST(
        request("POST", { body: "a".repeat(3 * 1024 * 1024 + 1) }),
        params(endpoint),
      )
    ).status,
    413,
  );
  assert.equal(fetch.mock.calls.length, 1);
});

for (const [key, ip, signed] of [
  [undefined, "192.0.2.42", false],
  ["synthetic-key", undefined, false],
  ["synthetic-key", "invalid", false],
  ["synthetic-key", "192.0.2.42", true],
]) {
  test(`CT-01 só encaminha origem configurada e válida (${key ? ip : "local"})`, async (t) => {
    vi.stubEnv("MODO_EDGE_PROXY_KEY", key);
    try {
      const fetch = t.mock.method(globalThis, "fetch", async () =>
        Response.json({}),
      );
      const headers = {
        "x-odonto-client-ip": "203.0.113.88",
        "x-odonto-proxy-proof": "untrusted",
      };
      if (ip) headers["cf-connecting-ip"] = ip;
      await GET(request("GET", { headers }), params(["version"]));
      const forwarded = fetch.mock.calls[0].arguments[1].headers;
      assert.equal(forwarded.get("x-odonto-client-ip"), signed ? ip : null);
      assert.equal(
        forwarded.get("x-odonto-proxy-proof"),
        signed
          ? createHmac("sha256", key).update(ip).digest("hex").toUpperCase()
          : null,
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });
}

function request(method, options = {}) {
  const url = new URL(options.path ?? "/api/v1/items", origin);
  return Object.assign(
    new Request(url, {
      method,
      headers: { host: url.host, ...options.headers },
      body: options.body,
      ...(options.body instanceof ReadableStream ? { duplex: "half" } : {}),
    }),
    { nextUrl: url },
  );
}

test("DOM-03 a API de um site público rejeita sessão e escrita", async (t) => {
  vi.stubEnv("MODO_PUBLIC_CLINIC_HOSTS", "clinica-a.example.test");
  const headers = { host: "clinica-a.example.test" };
  try {
    const fetch = t.mock.method(globalThis, "fetch", async () =>
      Response.json({}),
    );
    assert.equal(
      (
        await GET(
          request("GET", { headers }),
          params(["clinic", "subscription"]),
        )
      ).status,
      404,
    );
    assert.equal(
      (await POST(request("POST", { headers }), params(["version"]))).status,
      404,
    );
    assert.equal(
      (await GET(request("GET", { headers }), params(["version"]))).status,
      200,
    );
    assert.equal(fetch.mock.callCount(), 1);
  } finally {
    vi.unstubAllEnvs();
  }
});

test("PUB-04 a API não encaminha sessão de host removido ou do outro ambiente", async (t) => {
  vi.stubEnv("MODO_SAAS_HOSTS", "dev.modoclinica.com");
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({}),
  );
  try {
    for (const host of ["modoclinica.com", "removido.example.test"]) {
      const headers = {
        host,
        cookie: "odonto_session=synthetic",
        "x-forwarded-host": "dev.modoclinica.com",
      };
      assert.equal(
        (
          await GET(
            request("GET", { headers }),
            params(["clinic", "subscription"]),
          )
        ).status,
        404,
      );
      assert.equal(
        (await GET(request("GET", { headers }), params(["version"]))).status,
        404,
      );
    }
    assert.equal(fetch.mock.callCount(), 0);
    assert.equal(
      (
        await GET(
          request("GET", { headers: { host: "dev.modoclinica.com" } }),
          params(["version"]),
        )
      ).status,
      200,
    );
    assert.equal(fetch.mock.callCount(), 1);
  } finally {
    vi.unstubAllEnvs();
  }
});

for (const [endpoint, authHeader] of [
  ["webhooks/mercadopago", "x-signature"],
  ["webhooks/twilio/inbound", "x-twilio-signature"],
  ["webhooks/twilio/status", "x-twilio-signature"],
]) {
  test(`V2 proxy de callback encaminha apenas a assinatura do fornecedor: ${endpoint}`, async (t) => {
    const fetch = t.mock.method(globalThis, "fetch", async () =>
      Response.json({}),
    );
    const response = await POST(
      request("POST", {
        headers: {
          cookie: "odonto_session=synthetic",
          "x-request-id": "fixture",
          "x-odonto-request": "1",
          [authHeader]: "fixture-signature",
        },
        body: "fixture",
      }),
      params(endpoint.split("/")),
    );
    assert.equal(response.status, 200);
    const actual = fetch.mock.calls[0].arguments[1].headers;
    assert.equal(actual.get(authHeader), "fixture-signature");
    assert.equal(actual.has("cookie"), false);
    assert.equal(actual.has("x-odonto-request"), false);
    assert.equal(
      actual.get("x-request-id"),
      endpoint.includes("mercadopago") ? "fixture" : null,
    );
  });
}

test("ASVS-04 encaminha exatamente 256 KiB de JSON em bytes", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({}),
  );
  const body = `"${"á".repeat(128 * 1024 - 1)}"`;
  const response = await POST(request("POST", { body }), params(["items"]));

  assert.equal(response.status, 200);
  const forwarded = fetch.mock.calls[0].arguments[1].body;
  assert.equal(forwarded.byteLength, 256 * 1024);
  assert.equal(new TextDecoder().decode(forwarded), body);
});

test("ASVS-04 interrompe o corpo sem tamanho declarado ao ultrapassar 256 KiB", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch");
  const cancel = vi.fn();
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(256 * 1024));
      controller.enqueue(new Uint8Array([32]));
    },
    cancel,
  });
  const response = await POST(request("POST", { body }), params(["items"]));

  assert.equal(response.status, 413);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(cancel.mock.calls.length, 1);
});

test("CT-01 proxy encaminha consulta e cookies com os cabeçalhos necessários", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json([{ id: "patient-qa" }], {
      headers: {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "x-demo-private": "server-only",
      },
    }),
  );
  const response = await GET(
    request("GET", {
      path: "/api/v1/patients?offset=50",
      headers: {
        cookie: "odonto_session=synthetic",
        authorization: "unrelated",
      },
    }),
    params(["patients"]),
  );
  const [url, upstream] = fetch.mock.calls[0].arguments;
  assert.equal(url.pathname, "/api/v1/patients");
  assert.equal(url.search, "?offset=50");
  assert.equal(upstream.headers.get("cookie"), "odonto_session=synthetic");
  assert.equal(upstream.headers.has("authorization"), false);
  assert.equal(upstream.redirect, "manual");
  assert.equal(upstream.body, undefined);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.has("x-demo-private"), false);
  assert.deepEqual(await response.json(), [{ id: "patient-qa" }]);
});

for (const [method, forward] of [
  ["POST", POST],
  ["PUT", PUT],
  ["DELETE", DELETE],
]) {
  test(`CT-01 proxy de mesma origem preserva ${method}, JSON e sessão em 204`, async (t) => {
    const cookies = [
      "odonto_session=synthetic; path=/; httponly; samesite=strict",
      "secondary=example; path=/",
    ];
    const headers = new Headers();
    for (const cookie of cookies) headers.append("Set-Cookie", cookie);
    const fetch = t.mock.method(
      globalThis,
      "fetch",
      async () => new Response(null, { status: 204, headers }),
    );
    const body = method === "DELETE" ? undefined : '{"name":"Teste"}';
    const response = await forward(
      request(method, {
        headers: {
          origin,
          "x-odonto-request": "1",
          "content-type": "application/json",
        },
        body,
      }),
      params(["patients", "item-qa"]),
    );
    assert.equal(response.status, 204);
    assert.equal(await response.text(), "");
    assert.deepEqual(response.headers.getSetCookie(), cookies);
    const [url, upstream] = fetch.mock.calls[0].arguments;
    assert.equal(url.pathname, "/api/v1/patients/item-qa");
    assert.equal(upstream.method, method);
    assert.equal(upstream.headers.get("x-odonto-request"), "1");
    assert.equal(
      upstream.body === undefined
        ? undefined
        : new TextDecoder().decode(upstream.body),
      body,
    );
  });
}

for (const [reason, headers] of [
  ["outro host", { origin: "http://outside.example.test" }],
  ["origem ausente no navegador", { origin: "null" }],
  ["origem malformada", { origin: "clinic.example.test" }],
  ["site distinto indicado pelo navegador", { "sec-fetch-site": "cross-site" }],
]) {
  test(`CT-01 proxy rejeita mutação com ${reason} antes de contatar a API`, async (t) => {
    const fetch = t.mock.method(globalThis, "fetch");
    const response = await POST(
      request("POST", { headers }),
      params(["interests"]),
    );
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(fetch.mock.callCount(), 0);
  });
}

for (const error of [
  new TypeError("Connection refused"),
  new DOMException("Expired", "TimeoutError"),
]) {
  test(`CT-01 proxy devolve erro temporário por ${error.name}`, async (t) => {
    t.mock.method(globalThis, "fetch", async () => {
      throw error;
    });
    const response = await GET(request("GET"), params(["version"]));
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), {
      title: "API temporariamente indisponível.",
    });
  });
}

test("CT-01 proxy não segue redirecionamento da API", async (t) => {
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(null, {
        status: 302,
        headers: { Location: "http://outside.example.test" },
      }),
  );
  const response = await GET(request("GET"), params(["version"]));
  assert.equal(response.status, 302);
  assert.equal(response.headers.has("location"), false);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(fetch.mock.calls[0].arguments[1].redirect, "manual");
});

test("ASVS-03 recusa destino fora da lista sem encaminhar dados", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({}),
  );
  try {
    for (const base of [
      "https://outside.example.test",
      "https://api:8443/other",
      "https://user@api:8443",
      "https://api:8443?query=1",
      "not-a-url",
    ]) {
      vi.stubEnv("INTERNAL_API_URL", base);
      const response = await GET(request("GET"), params(["version"]));
      assert.equal(response.status, 502, base);
      assert.equal(response.headers.get("cache-control"), "no-store");
    }
    assert.equal(fetch.mock.callCount(), 0);
  } finally {
    vi.unstubAllEnvs();
  }
});

test("ASVS-03 aceita as origens internas de desenvolvimento e implantação", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({}),
  );
  const origins = [
    "http://localhost:8080",
    "http://api:8080",
    "https://api:8443",
  ];
  try {
    for (const base of origins) {
      vi.stubEnv("INTERNAL_API_URL", base);
      assert.equal(
        (await GET(request("GET"), params(["version"]))).status,
        200,
      );
    }
    assert.deepEqual(
      fetch.mock.calls.map(({ arguments: [url] }) => url.origin),
      origins,
    );
  } finally {
    vi.unstubAllEnvs();
  }
});

test("CT-01 proxy recusa segmento relativo sem contatar a API", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch");
  for (const segment of [".", ".."]) {
    const response = await GET(
      request("GET", { path: "/api/v1/patients/" + segment + "/admin" }),
      params(["patients", segment, "admin"]),
    );
    assert.equal(response.status, 404);
  }
  assert.equal(fetch.mock.callCount(), 0);
});
