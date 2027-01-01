import { NextResponse, type NextRequest } from "next/server";

import { NoGateway, addressesFrom, fromOwnWindow, ownAddress, type Addresses } from "./lib/env";
import { SignInRefused, renew } from "./lib/oauth";
import { needsPerson, signInHref } from "./lib/paths";
import { sealedTokens, sessionCookie, sessionOptions, tokensAt } from "./lib/session";

/** The ways in and out, which look after the sign-in themselves. */
const IN_AND_OUT = /^\/studio\/(sign-in|sign-out|ended)$/;
/** Renewed this long before it ends, so it doesn't run out between here and the instance. */
const EARLY_MS = 60_000;

/**
 * Runs before a page, and before what a page asks the server to do. Sends someone who isn't signed in to do that where
 * a page needs it. An access token lasts an hour, and only here can its replacement be kept in the browser.
 */
export async function proxy(request: NextRequest) {
  if (!fromOwnWindow(request.headers)) return new NextResponse("Not allowed", { status: 403 });
  const { pathname, search } = request.nextUrl;
  let at: Addresses;
  try {
    at = addressesFrom(request.headers);
  } catch (cause) {
    if (!(cause instanceof NoGateway)) throw cause;
    // Nothing to open yet, so they are asked which gateway to use.
    return pathname === "/studio/gateway" ? NextResponse.next() : NextResponse.redirect(`${ownAddress()}/studio/gateway`, 303);
  }
  if (IN_AND_OUT.test(pathname)) return NextResponse.next();
  const name = sessionCookie(at);
  const cookie = request.cookies.get(name)?.value;
  const tokens = tokensAt(at, request.cookies);
  if (!tokens) {
    if (request.method !== "GET" || !needsPerson(pathname)) return NextResponse.next();
    // A cookie this server can't open belongs to someone who was signed in: they are told, not sent round again.
    return NextResponse.redirect(`${at.app}${cookie ? "/studio/ended" : signInHref(pathname + search)}`);
  }
  if (tokens.expiresAt - EARLY_MS > Date.now()) return NextResponse.next();
  try {
    const value = sealedTokens(at, await renew(at, tokens));
    request.cookies.set(name, value);
    const response = NextResponse.next({ request: { headers: request.headers } });
    response.cookies.set(name, value, sessionOptions(at));
    return response;
  } catch (cause) {
    // Refused: the person signed out elsewhere, or it went unused too long. Anything else may pass, so the cookie stays.
    if (!(cause instanceof SignInRefused)) return NextResponse.next();
    if (request.method === "GET" && needsPerson(pathname)) return NextResponse.redirect(`${at.app}/studio/ended`);
    request.cookies.delete(name);
    const response = NextResponse.next({ request: { headers: request.headers } });
    response.cookies.delete(name);
    return response;
  }
}

/** Not the scripts and styles, nor the pages that need no gateway. */
export const config = { matcher: ["/studio/((?!_next/|callback$|signed-out$|brand/).*)", "/studio"] };
