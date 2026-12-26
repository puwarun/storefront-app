import { NextResponse, type NextRequest } from "next/server";
import { appUrl } from "@/lib/app-url";

export function proxy(request: NextRequest) {
  const app = appUrl();
  // One address only: cookies and the Origin check are tied to APP_URL. A small page instead of
  // a redirect, because Next.js rewrites a redirect to its own host as relative, which would loop.
  if (request.headers.get("host") !== app.host) {
    const home = app.origin;
    return new NextResponse(
      `<!doctype html><html lang="th"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${home}/"><p>กรุณาเปิดร้านที่ <a href="${home}/">${home}</a></p></html>`,
      { status: 400, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
    );
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  // Next.js reads the nonce from this request header and puts it on its own scripts.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("content-security-policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  const set = (name: string, value: string) => response.headers.set(name, value);
  set("Content-Security-Policy", csp);
  set("X-Frame-Options", "DENY");
  set("X-Content-Type-Options", "nosniff");
  // Order links contain a secret, so no other site may learn which page a customer came from.
  set("Referrer-Policy", "no-referrer");
  if (/^\/(o|admin)(\/|$)/.test(request.nextUrl.pathname)) {
    set("X-Robots-Tag", "noindex, nofollow");
    set("Cache-Control", "no-store");
  }
  if (app.protocol === "https:") set("Strict-Transport-Security", "max-age=31536000");
  return response;
}

export const config = { matcher: ["/((?!_next/static|favicon.ico).*)"] };
