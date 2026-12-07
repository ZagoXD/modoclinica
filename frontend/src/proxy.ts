import { NextRequest, NextResponse } from "next/server";
import { readPublicClinicSite } from "@/shared/api/client";
import {
  clinicSiteCandidate,
  clinicSiteHost,
  saasHostAllowed,
} from "@/shared/lib";

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const development = process.env.NODE_ENV === "development";
  const authority = request.headers.get("host");
  const configuredHost = clinicSiteHost(authority);
  const path = request.nextUrl.pathname;
  const publicPage = ["/", "/robots.txt", "/sitemap.xml"].includes(path);
  const candidate = publicPage
    ? (configuredHost ?? clinicSiteCandidate(authority))
    : null;
  const site = candidate ? await readPublicClinicSite(candidate) : null;
  const host = configuredHost ?? (site ? candidate : null);

  const cardForm =
    (authority === "dev.modoclinica.com" ||
      (authority === "modoclinica.com" &&
        process.env.MODO_ENABLE_LIVE_CHECKOUT === "1")) &&
    !host &&
    path === "/acessos/cartao";
  const policy = [
    "default-src 'none'",
    "script-src 'self' 'nonce-" +
      nonce +
      "' 'strict-dynamic'" +
      (development ? " 'unsafe-eval'" : ""),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'" +
      (cardForm
        ? " https://api.mercadopago.com https://secure-fields.mercadopago.com https://api-static.mercadopago.com"
        : ""),
    ...(cardForm
      ? [
          "frame-src https://sdk.mercadopago.com https://secure-fields.mercadopago.com https://api-static.mercadopago.com",
        ]
      : []),
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "form-action 'self'",
  ].join("; ");
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", policy);
  let response: NextResponse;
  const indexable = site?.indexable === true;
  if (host && path === "/") {
    const target = request.nextUrl.clone();
    target.pathname = "/site-publico";
    response = NextResponse.rewrite(target, {
      request: { headers: requestHeaders },
    });
  } else if (host && path === "/robots.txt") {
    const sitemap = indexable
      ? "Sitemap: https://" + host + "/sitemap.xml\n"
      : "";
    response = new NextResponse(
      "User-agent: *\nAllow: /$\nDisallow: /\n" + sitemap,
      {
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      },
    );
  } else if (host && path === "/sitemap.xml" && indexable) {
    response = new NextResponse(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://' +
        host +
        "/</loc></url></urlset>",
      { headers: { "Content-Type": "application/xml; charset=utf-8" } },
    );
  } else if (host || !saasHostAllowed(authority)) {
    response = new NextResponse(null, { status: 404 });
  } else {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "no-store");
  if (host && !indexable) response.headers.set("X-Robots-Tag", "noindex");
  return response;
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico).*)"],
};
