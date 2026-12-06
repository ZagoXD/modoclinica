import { NextRequest, NextResponse } from "next/server";
import { clinicSiteHost, saasHostAllowed } from "@/shared/lib";

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const development = process.env.NODE_ENV === "development";
  const policy = [
    "default-src 'none'",
    "script-src 'self' 'nonce-" +
      nonce +
      "' 'strict-dynamic'" +
      (development ? " 'unsafe-eval'" : ""),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "form-action 'self'",
  ].join("; ");
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", policy);
  const authority = request.headers.get("host");
  const host = clinicSiteHost(authority);
  let response: NextResponse;
  if (host && request.nextUrl.pathname === "/") {
    const target = request.nextUrl.clone();
    target.pathname = "/site-publico";
    response = NextResponse.rewrite(target, {
      request: { headers: requestHeaders },
    });
  } else if (host && request.nextUrl.pathname === "/robots.txt") {
    response = new NextResponse("User-agent: *\nDisallow: /\n", {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  } else if (host || !saasHostAllowed(authority)) {
    response = new NextResponse(null, { status: 404 });
  } else {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "no-store");
  if (host) response.headers.set("X-Robots-Tag", "noindex");
  return response;
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico).*)"],
};
