import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE } from "@/lib/auth/session";
import { origin } from "@/lib/origin";

/**
 * Signs out. A form may name a path on this instance to go to next, such as back to sign in as someone else.
 * The address is the instance's public one: behind a host's proxy the request's own URL is the address the
 * server listens on, such as 0.0.0.0:3000, which a browser can't open.
 */
export async function POST(request: NextRequest) {
  const next = (await request.formData().catch(() => null))?.get("next");
  const path = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  const response = NextResponse.redirect(new URL(path, await origin()), 303);
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
