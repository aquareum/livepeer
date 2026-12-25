import { NextResponse, type NextRequest } from "next/server";

import { addressesFrom } from "./lib/env";
import { SignInRefused, renew } from "./lib/oauth";
import { needsPerson, signInHref } from "./lib/paths";
import { SESSION_COOKIE, sealed, sessionOptions, tokensIn } from "./lib/session";

/** Renewed this long before it ends, so it doesn't run out between here and the instance. */
const EARLY_MS = 60_000;

/**
 * Runs before a page, and before what a page asks the server to do. Sends someone who isn't signed in to do that where
 * a page needs it. An access token lasts an hour, and only here can its replacement be kept in the browser.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const at = addressesFrom(request.headers);
  const cookie = request.cookies.get(SESSION_COOKIE)?.value;
  const tokens = tokensIn(cookie);
  if (!tokens) {
    if (request.method !== "GET" || !needsPerson(pathname)) return NextResponse.next();
    // A cookie this server can't open belongs to someone who was signed in: they are told, not sent round again.
    return NextResponse.redirect(`${at.app}${cookie ? "/studio/ended" : signInHref(pathname + search)}`);
  }
  if (tokens.expiresAt - EARLY_MS > Date.now()) return NextResponse.next();
  try {
    const value = sealed(await renew(at, tokens));
    request.cookies.set(SESSION_COOKIE, value);
    const response = NextResponse.next({ request: { headers: request.headers } });
    response.cookies.set(SESSION_COOKIE, value, sessionOptions(at));
    return response;
  } catch (cause) {
    // Refused: the person signed out elsewhere, or it went unused too long. Anything else may pass, so the cookie stays.
    if (!(cause instanceof SignInRefused)) return NextResponse.next();
    if (request.method === "GET" && needsPerson(pathname)) return NextResponse.redirect(`${at.app}/studio/ended`);
    request.cookies.delete(SESSION_COOKIE);
    const response = NextResponse.next({ request: { headers: request.headers } });
    response.cookies.delete(SESSION_COOKIE);
    return response;
  }
}

/** Not the scripts and styles, nor the way in and out. */
export const config = { matcher: ["/studio/((?!_next/|sign-in$|callback$|sign-out$|signed-out$|ended$).*)", "/studio"] };
