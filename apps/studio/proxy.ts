import { NextResponse, type NextRequest } from "next/server";

import { SignInRefused, renew } from "./lib/oauth";
import { SESSION_COOKIE, SESSION_OPTIONS, sealed, tokensIn } from "./lib/session";

/** Renewed this long before it ends, so it doesn't run out between here and the instance. */
const EARLY_MS = 60_000;

/** Runs before a page, and before what a page asks the server to do. An access token lasts an hour, and only here can its replacement be kept in the browser. */
export async function proxy(request: NextRequest) {
  const tokens = tokensIn(request.cookies.get(SESSION_COOKIE)?.value);
  if (!tokens || tokens.expiresAt - EARLY_MS > Date.now()) return NextResponse.next();
  try {
    const value = sealed(await renew(tokens));
    request.cookies.set(SESSION_COOKIE, value);
    const response = NextResponse.next({ request: { headers: request.headers } });
    response.cookies.set(SESSION_COOKIE, value, SESSION_OPTIONS);
    return response;
  } catch (cause) {
    // Refused: the person disconnected this app, or it went unused too long. Anything else may pass, so the cookie stays.
    if (!(cause instanceof SignInRefused)) return NextResponse.next();
    request.cookies.delete(SESSION_COOKIE);
    const response = NextResponse.next({ request: { headers: request.headers } });
    response.cookies.delete(SESSION_COOKIE);
    return response;
  }
}

export const config = { matcher: ["/library"] };
