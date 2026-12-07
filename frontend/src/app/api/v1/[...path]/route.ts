import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import type { NextRequest } from "next/server";
import { clinicSiteHost, saasHostAllowed } from "@/shared/lib";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ path: string[] }> };
const maxBodyBytes = 256 * 1024;
const localApiOrigin = "http://localhost:8080";
const allowedApiOrigins = new Set([
  localApiOrigin,
  "http://api:8080",
  "https://api:8443",
]);
const exposed = [
  "cache-control",
  "content-type",
  "content-disposition",
  "referrer-policy",
  "x-frame-options",
  "x-content-type-options",
];

async function readBody(stream: ReadableStream<Uint8Array>, limit: number) {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

async function forward(request: NextRequest, { params }: Context) {
  const safe = request.method === "GET";
  const { path } = await params;
  const authority = request.headers.get("host");
  const clinicHost = clinicSiteHost(authority);
  if (
    clinicHost
      ? !safe || path.join("/") !== "version"
      : !saasHostAllowed(authority)
  ) {
    return new Response(null, {
      status: 404,
      headers: { "cache-control": "no-store" },
    });
  }

  const origin = request.headers.get("origin");
  const crossOrigin =
    origin !== null &&
    (!URL.canParse(origin) || new URL(origin).host !== authority);
  if (
    !safe &&
    (crossOrigin || request.headers.get("sec-fetch-site") === "cross-site")
  ) {
    return Response.json(
      { title: "Origem não autorizada." },
      { status: 403, headers: { "cache-control": "no-store" } },
    );
  }

  const mercadoPagoCallback =
    request.method === "POST" && path.join("/") === "webhooks/mercadopago";
  const twilioCallback =
    request.method === "POST" &&
    ["webhooks/twilio/inbound", "webhooks/twilio/status"].includes(
      path.join("/"),
    );
  if (path.some((segment) => segment === "." || segment === "..")) {
    return new Response(null, { status: 404 });
  }
  const upstream = URL.parse(process.env.INTERNAL_API_URL ?? localApiOrigin);
  if (
    !upstream ||
    !allowedApiOrigins.has(upstream.origin) ||
    upstream.href !== `${upstream.origin}/`
  ) {
    return unavailable();
  }
  upstream.pathname = "/api/v1/" + path.map(encodeURIComponent).join("/");
  upstream.search = request.nextUrl.search;
  const headers = new Headers();
  const inbound = mercadoPagoCallback
    ? ["content-type", "x-signature", "x-request-id"]
    : twilioCallback
      ? ["content-type", "x-twilio-signature"]
      : ["accept", "cookie", "content-type", "x-odonto-request"];
  for (const name of inbound) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const proxyKey = process.env.MODO_EDGE_PROXY_KEY;
  const clientIp = request.headers.get("cf-connecting-ip");
  if (proxyKey && clientIp && isIP(clientIp)) {
    const proof = createHmac("sha256", proxyKey).update(clientIp).digest("hex");
    headers.set("x-odonto-client-ip", clientIp);
    headers.set("x-odonto-proxy-proof", proof.toUpperCase());
  }
  const regulatoryUpload =
    request.method === "POST" &&
    /^clinic\/whatsapp\/line-orders\/[a-f0-9-]{36}\/regulatory$/i.test(
      path.join("/"),
    );
  const limit = regulatoryUpload ? 3 * 1024 * 1024 : maxBodyBytes;
  try {
    const body =
      safe || !request.body ? undefined : await readBody(request.body, limit);
    if (body === null) {
      return Response.json(
        { title: `O corpo da requisição excede ${limit / 1024} KiB.` },
        { status: 413, headers: { "cache-control": "no-store" } },
      );
    }
    const result = await fetch(upstream, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(regulatoryUpload ? 90000 : 15000),
    });
    const forwarded = new Headers({ "cache-control": "no-store" });
    for (const name of exposed) {
      const value = result.headers.get(name);
      if (value) forwarded.set(name, value);
    }
    for (const cookie of result.headers.getSetCookie())
      forwarded.append("set-cookie", cookie);
    return new Response(result.body, {
      status: result.status,
      headers: forwarded,
    });
  } catch {
    return unavailable();
  }
}

function unavailable() {
  return Response.json(
    { title: "API temporariamente indisponível." },
    { status: 502, headers: { "cache-control": "no-store" } },
  );
}

export { forward as GET, forward as POST, forward as PUT, forward as DELETE };
