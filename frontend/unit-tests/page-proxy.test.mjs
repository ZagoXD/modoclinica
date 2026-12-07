import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { vi } from "vitest";
import { config, proxy } from "../src/proxy.ts";
import { clinicSiteCandidate } from "../src/shared/lib/clinic-site-host.ts";
import { test } from "./support.mjs";

const page = () => new NextRequest("http://clinic.example.test/painel");
const nonceOf = (policy) => policy.match(/'nonce-([^']+)'/)[1];

test("COM-04 checkout em produção libera o frame na rota autorizada", async () => {
  vi.stubEnv("MODO_ENABLE_LIVE_CHECKOUT", "1");
  try {
    const request = new NextRequest("https://modoclinica.com/acessos/cartao", {
      headers: { host: "modoclinica.com" },
    });
    assert.match(
      (await proxy(request)).headers.get("content-security-policy"),
      /frame-src https:\/\/sdk\.mercadopago\.com/,
    );
  } finally {
    vi.unstubAllEnvs();
  }
});
const policyIn = async (environment) => {
  vi.stubEnv("NODE_ENV", environment);
  try {
    return await proxy(page());
  } finally {
    vi.unstubAllEnvs();
  }
};

test("CP-05 proxy de páginas aplica CSP com nonce e desativa o cache", async () => {
  const response = await policyIn("production");
  const policy = response.headers.get("content-security-policy");
  const directives = policy.split("; ");
  for (const directive of [
    "default-src 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "form-action 'self'",
  ])
    assert.ok(directives.includes(directive), directive);
  assert.equal(
    directives.find((item) => item.startsWith("script-src")),
    `script-src 'self' 'nonce-${nonceOf(policy)}' 'strict-dynamic'`,
  );
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(
    response.headers.get("x-middleware-request-content-security-policy"),
    policy,
  );
});

test("CP-05 proxy de páginas gera um nonce novo a cada requisição", async () => {
  const first = (await proxy(page())).headers.get("content-security-policy");
  const second = (await proxy(page())).headers.get("content-security-policy");
  assert.notEqual(nonceOf(first), nonceOf(second));
});

test("CP-05 proxy de páginas só libera eval em desenvolvimento", async () => {
  assert.match(
    (await policyIn("development")).headers.get("content-security-policy"),
    /'strict-dynamic' 'unsafe-eval'; /,
  );
  for (const environment of ["production", "test"])
    assert.doesNotMatch(
      (await policyIn(environment)).headers.get("content-security-policy"),
      /unsafe-eval/,
      environment,
    );
});

test("BIL-04 iframe de pagamento fica restrito à rota de cartão em dev", async () => {
  for (const [host, path, allowed] of [
    ["dev.modoclinica.com", "/acessos/cartao", true],
    ["dev.modoclinica.com", "/acessos", false],
    ["modoclinica.com", "/acessos/cartao", false],
  ]) {
    const request = new NextRequest("https://" + host + path, {
      headers: { host },
    });
    const policy = (await proxy(request)).headers.get(
      "content-security-policy",
    );
    assert.equal(policy.includes("frame-src https://"), allowed);
    assert.equal(policy.includes("https://api.mercadopago.com"), allowed);
    assert.equal(
      policy.includes("https://api-static.mercadopago.com"),
      allowed,
    );
    assert.match(policy, /frame-ancestors 'none'/);
  }
});

test("CP-05 proxy de páginas não intercepta a API nem os arquivos estáticos", () => {
  const [pattern] = config.matcher;
  const matches = (path) => new RegExp("^" + pattern + "$").test(path);
  assert.ok(matches("/painel"));
  assert.ok(matches("/"));
  for (const path of [
    "/api/v1/patients",
    "/_next/static/chunks/app.js",
    "/_next/image",
    "/favicon.ico",
  ])
    assert.equal(matches(path), false, path);
});

test("DOM-03 host de clínica publica somente a home e protege rotas privadas", async (t) => {
  vi.stubEnv("MODO_PUBLIC_CLINIC_HOSTS", "clinica-a.example.test");
  const reader = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 404 }),
  );
  try {
    const target = (path, host = "CLINICA-A.example.test:443") =>
      new NextRequest("https://clinica-a.example.test" + path, {
        headers: { host },
      });
    const home = await proxy(target("/"));
    assert.match(home.headers.get("x-middleware-rewrite"), /\/site-publico$/);
    assert.equal(home.headers.get("x-robots-tag"), "noindex");
    const robots = await proxy(target("/robots.txt"));
    assert.equal(
      await robots.text(),
      "User-agent: *\nAllow: /$\nDisallow: /\n",
    );
    assert.equal((await proxy(target("/sitemap.xml"))).status, 404);
    for (const path of ["/login", "/painel", "/configuracoes", "/site-publico"])
      assert.equal((await proxy(target(path))).status, 404, path);
    assert.equal(
      (await proxy(target("/", "modoclinica.com"))).headers.get(
        "x-middleware-rewrite",
      ),
      null,
    );
    assert.equal(reader.mock.callCount(), 3);
  } finally {
    vi.unstubAllEnvs();
  }
});

test("PUB-04 hostname desconhecido não herda a entrada SaaS pelo proxy", async (t) => {
  vi.stubEnv("MODO_SAAS_HOSTS", "dev.modoclinica.com");
  vi.stubEnv(
    "MODO_PUBLIC_CLINIC_HOSTS",
    "clinica-a.example.test, dev.modoclinica.com",
  );
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 404 }),
  );
  try {
    const target = (path, host) =>
      new NextRequest("https://" + host + path, {
        headers: { host, "x-forwarded-host": "dev.modoclinica.com" },
      });
    for (const hostname of ["modoclinica.com", "desconhecido.example.test"]) {
      assert.equal((await proxy(target("/", hostname))).status, 404);
      assert.equal((await proxy(target("/login", hostname))).status, 404);
    }
    assert.equal(
      (await proxy(target("/login", "DEV.MODOCLINICA.COM:443"))).status,
      200,
    );
    assert.match(
      (await proxy(target("/", "clinica-a.example.test."))).headers.get(
        "x-middleware-rewrite",
      ),
      /\/site-publico$/,
    );
    assert.equal(
      (await proxy(target("/login", "clinica-a.example.test."))).status,
      404,
    );
  } finally {
    vi.unstubAllEnvs();
  }
});

test("DOM-02 SEO publica sitemap apenas quando a API confirma a clínica e a indexação", async (t) => {
  const host = "clinica.example.com";
  const target = (path) =>
    new NextRequest("https://" + host + path, { headers: { host } });
  vi.stubEnv("INTERNAL_API_URL", "https://api:8443");
  vi.stubEnv("MODO_PUBLIC_CLINIC_HOSTS", host);
  let indexable = "true";
  let owner = host;
  let timeout = false;
  const reader = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(
      String(url),
      "https://api:8443/api/v1/public/clinic-sites/" + host,
    );
    if (timeout) throw new Error("Origem indisponível");
    return Response.json(
      { hostname: owner },
      { headers: { "X-Modo-Site-Indexable": indexable } },
    );
  });
  try {
    assert.equal((await proxy(target("/"))).headers.get("x-robots-tag"), null);
    const sitemap = await proxy(target("/sitemap.xml"));
    assert.equal(
      sitemap.headers.get("content-type"),
      "application/xml; charset=utf-8",
    );
    assert.equal(sitemap.headers.get("cache-control"), "no-store");
    assert.match(
      await sitemap.text(),
      /<loc>https:\/\/clinica\.example\.com\/<\/loc>/,
    );
    const robots = await proxy(target("/robots.txt"));
    assert.match(
      await robots.text(),
      /Sitemap: https:\/\/clinica\.example\.com\/sitemap\.xml/,
    );

    indexable = "false";
    assert.equal(
      (await proxy(target("/"))).headers.get("x-robots-tag"),
      "noindex",
    );
    assert.equal((await proxy(target("/sitemap.xml"))).status, 404);
    indexable = "true";
    owner = "outra.example.com";
    assert.equal((await proxy(target("/sitemap.xml"))).status, 404);
    timeout = true;
    assert.equal(
      (await proxy(target("/"))).headers.get("x-robots-tag"),
      "noindex",
    );
    assert.equal(reader.mock.callCount(), 7);
    vi.stubEnv("INTERNAL_API_URL", "https://api.example.com");
    assert.equal((await proxy(target("/sitemap.xml"))).status, 404);
    assert.equal(reader.mock.callCount(), 7);
  } finally {
    vi.unstubAllEnvs();
  }
});

test("apenas domínios dinâmicos publicados são servidos e o painel continua no SaaS", async (t) => {
  const host = "clinica.gustavo.example.test";
  vi.stubEnv("MODO_DYNAMIC_CLINIC_HOSTS", "1");
  vi.stubEnv("MODO_SAAS_HOSTS", "modoclinica.com");
  vi.stubEnv("INTERNAL_API_URL", "https://api:8443");
  const reader = t.mock.method(globalThis, "fetch", async (url) =>
    String(url).endsWith("/" + host)
      ? Response.json({ hostname: host })
      : new Response(null, { status: 404 }),
  );
  const target = (path, authority = host) =>
    new NextRequest("https://" + authority + path, {
      headers: { host: authority },
    });
  try {
    assert.equal(clinicSiteCandidate("bad..host"), null);
    assert.equal(clinicSiteCandidate(null), null);
    assert.equal(clinicSiteCandidate("127.0.0.1"), null);
    assert.equal(clinicSiteCandidate("x".repeat(254) + ".com"), null);
    assert.equal(clinicSiteCandidate("modoclinica.com"), null);
    assert.match(
      (await proxy(target("/"))).headers.get("x-middleware-rewrite"),
      /\/site-publico$/,
    );
    assert.equal((await proxy(target("/robots.txt"))).status, 200);
    assert.equal((await proxy(target("/painel"))).status, 404);
    assert.equal((await proxy(target("/site-publico"))).status, 404);
    assert.equal(
      (await proxy(target("/", "sem-site.example.test"))).status,
      404,
    );
    assert.equal(reader.mock.callCount(), 3);
  } finally {
    vi.unstubAllEnvs();
  }
});
