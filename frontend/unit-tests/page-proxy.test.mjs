import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { vi } from "vitest";
import { config, proxy } from "../src/proxy.ts";
import { test } from "./support.mjs";

const page = () => new NextRequest("http://clinic.example.test/painel");
const nonceOf = (policy) => policy.match(/'nonce-([^']+)'/)[1];
const policyIn = (environment) => {
  vi.stubEnv("NODE_ENV", environment);
  try {
    return proxy(page());
  } finally {
    vi.unstubAllEnvs();
  }
};

test("CP-05 proxy de páginas aplica CSP com nonce e desativa o cache", () => {
  const response = policyIn("production");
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

test("CP-05 proxy de páginas gera um nonce novo a cada requisição", () => {
  const first = proxy(page()).headers.get("content-security-policy");
  const second = proxy(page()).headers.get("content-security-policy");
  assert.notEqual(nonceOf(first), nonceOf(second));
});

test("CP-05 proxy de páginas só libera eval em desenvolvimento", () => {
  assert.match(
    policyIn("development").headers.get("content-security-policy"),
    /'strict-dynamic' 'unsafe-eval'; /,
  );
  for (const environment of ["production", "test"])
    assert.doesNotMatch(
      policyIn(environment).headers.get("content-security-policy"),
      /unsafe-eval/,
      environment,
    );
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

test("DOM-03 host de clínica publica somente a home e protege rotas privadas", async () => {
  vi.stubEnv("MODO_PUBLIC_CLINIC_HOSTS", "clinica-a.example.test");
  try {
    const target = (path, host = "CLINICA-A.example.test:443") =>
      new NextRequest("https://clinica-a.example.test" + path, {
        headers: { host },
      });
    const home = proxy(target("/"));
    assert.match(home.headers.get("x-middleware-rewrite"), /\/site-publico$/);
    assert.equal(home.headers.get("x-robots-tag"), "noindex");
    const robots = proxy(target("/robots.txt"));
    assert.match(await robots.text(), /Disallow: \//);
    for (const path of ["/login", "/painel", "/configuracoes", "/site-publico"])
      assert.equal(proxy(target(path)).status, 404, path);
    assert.equal(
      proxy(target("/", "modoclinica.com")).headers.get("x-middleware-rewrite"),
      null,
    );
  } finally {
    vi.unstubAllEnvs();
  }
});

test("PUB-04 hostname desconhecido não herda a entrada SaaS pelo proxy", () => {
  vi.stubEnv("MODO_SAAS_HOSTS", "dev.modoclinica.com");
  vi.stubEnv(
    "MODO_PUBLIC_CLINIC_HOSTS",
    "clinica-a.example.test, dev.modoclinica.com",
  );
  try {
    const target = (path, host) =>
      new NextRequest("https://" + host + path, {
        headers: { host, "x-forwarded-host": "dev.modoclinica.com" },
      });
    for (const hostname of ["modoclinica.com", "desconhecido.example.test"]) {
      assert.equal(proxy(target("/", hostname)).status, 404);
      assert.equal(proxy(target("/login", hostname)).status, 404);
    }
    assert.equal(
      proxy(target("/login", "DEV.MODOCLINICA.COM:443")).status,
      200,
    );
    assert.match(
      proxy(target("/", "clinica-a.example.test.")).headers.get(
        "x-middleware-rewrite",
      ),
      /\/site-publico$/,
    );
    assert.equal(
      proxy(target("/login", "clinica-a.example.test.")).status,
      404,
    );
  } finally {
    vi.unstubAllEnvs();
  }
});
