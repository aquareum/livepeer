import "server-only";

import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE, STUDIO_COOKIE } from "./auth/session";
import { env } from "./env";

/**
 * Studio is an app of its own (`apps/studio`), running at an address only this server reaches (`STUDIO_URL`), which
 * `start.mjs` sets for the one it starts. The instance passes everything under /studio on to it, so to people the two are one site.
 */
function studioAddress(): string | null {
  const url = env("STUDIO_URL");
  return url ? new URL(url).origin : null;
}

/** Where Studio's people come back to when they have signed in. */
export const studioCallback = (origin: string): string => `${origin}/studio/callback`;

/** The pages between being signed in and not. Someone on one of them isn't sent anywhere else. */
const DOORS = new Set(["/studio/sign-in", "/studio/callback", "/studio/sign-out", "/studio/signed-out", "/studio/ended"]);
/** The instance's own cookies, by how their names begin. Studio is another app, so it is never sent one. */
const OURS = "aq_";

export const isStudioPath = (pathname: string): boolean => pathname === "/studio" || pathname.startsWith("/studio/");

/**
 * Hands a request to Studio. Someone who is signed in here and not there is signed in there first, which asks them
 * nothing. `origin` is this instance's public address, which Studio goes by too.
 */
export function passToStudio(request: NextRequest, origin: string, signedIn: boolean): NextResponse {
  const address = studioAddress();
  // Only a server started some other way than `start.mjs` has none.
  if (!address) return new NextResponse("Studio isn't running. Start this instance with start.mjs, or set STUDIO_URL to where its Studio is.", { status: 503 });
  const { pathname, search } = request.nextUrl;
  const page = request.method === "GET" && request.headers.get("sec-fetch-dest") !== "empty" && !pathname.startsWith("/studio/_next/") && !DOORS.has(pathname);
  if (page && signedIn && !request.cookies.has(STUDIO_COOKIE)) {
    return NextResponse.redirect(`${origin}/studio/sign-in?next=${encodeURIComponent(pathname + search)}`);
  }
  const headers = new Headers(request.headers);
  const cookies = request.cookies.getAll().filter(({ name }) => !name.startsWith(OURS));
  if (cookies.length > 0) headers.set("cookie", cookies.map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join("; "));
  else headers.delete("cookie");
  headers.delete("authorization");
  headers.set("x-livepeer-origin", origin);
  const response = NextResponse.rewrite(new URL(`${address}${pathname}${search}`), { request: { headers } });
  // Signing out of Studio ends the session here too, so its cookie goes with it. Studio refuses the same request from another site.
  if (pathname === "/studio/sign-out" && request.method === "POST" && request.headers.get("origin") === origin) response.cookies.delete(SESSION_COOKIE);
  return response;
}
