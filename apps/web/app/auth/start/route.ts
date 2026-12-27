import { randomBytes } from "node:crypto";

import { THEME_COOKIE } from "@livepeer/ui";
import { NextResponse, type NextRequest } from "next/server";

import { appBeyond } from "@/lib/agents/trusted";
import { returnPath } from "@/lib/auth/return-path";
import { seal } from "@/lib/auth/seal";
import { FLOW_COOKIE, SESSION_COOKIE, SIGNED_OUT_COOKIE, authProvider, readSessionValue, sessionSecret, signInAtProvider, signInConnected } from "@/lib/auth/session";
import { testSignInRefused } from "@/lib/auth/test-sign-in";
import { signInChangeIn, signInChangeable } from "@/lib/auth/sign-in-methods";
import type { SignInChange, SignInMethod } from "@/lib/auth/types";
import { signInMethods } from "@/lib/auth/methods";
import { nativeStart, type NativeFlow } from "@/lib/devices/flow";
import { invitationIn } from "@/lib/operators/links";
import { personInvitationIn } from "@livepeer/api-client/person-invitations";
import { publicOrigin } from "@/lib/public-api/instance";

const METHODS: SignInMethod[] = ["email", "passkey", "google", "apple", "discord", "coinbase", "wallet", "operator"];

/**
 * Begins sign-in with the chosen method: remembers where to return, then hands the browser to the identity
 * provider. The native apps open this in the system's auth session with `client`, `challenge` and `state`,
 * and get the result back at their own address instead of a cookie.
 */
export async function GET(request: NextRequest) {
  // When a server action sends the browser here, as the console does before a change, the framework first
  // asks for this address in the background, on the server and again from the page. Each asking would begin
  // a sign-in of its own, and the last to answer would leave a cookie that doesn't match the one the browser
  // is in the middle of. A sign-in is begun only by the browser opening this address itself. Anything else
  // is answered with nothing, which the framework takes as "open it as a page".
  if (request.headers.has("rsc") || request.headers.has("next-router-prefetch") || request.method === "HEAD") return new NextResponse(null, { status: 204 });
  const params = request.nextUrl.searchParams;
  const origin = await publicOrigin(request);
  const native = await nativeStart(params);
  if (native && "refusal" in native) return native.refusal;

  // With no identity provider connected there is nothing to begin: the sign-in page says so.
  if (!(await signInConnected())) return native ? native.fail("method") : NextResponse.redirect(new URL("/sign-in", origin));

  const method = METHODS.find((entry) => entry === params.get("method"));
  const offered: string[] = await signInMethods();
  const forConsole = native?.flow.purpose === "operator";
  // The development operator sign-in is for the console: on the web, or in the app when it asks for the console.
  const allowed = method === "operator" ? (await authProvider()).id === "mock" && (!native || forConsole) : method !== undefined && offered.includes(method);
  // No method, on an instance whose provider's own page is where one is picked: straight there.
  const fresh = params.get("fresh") === "1";
  // Someone signed in who is asked to confirm it is them, as before a change in the console, is named to the
  // provider, so its page asks only for their password or passkey.
  const cookie = native ? undefined : request.cookies.get(SESSION_COOKIE)?.value;
  const standing = await readSessionValue(cookie);
  // So is someone changing how they sign in, which only the provider's own pages do. It is for whoever is signed in here.
  const change = standing && (await signInChangeable()) ? signInChangeIn(params) : null;
  if (params.has("change") && !change) return NextResponse.redirect(new URL(returnPath(params.get("next")), origin));
  const confirming = (fresh || change) && params.get("method") === null ? standing : null;
  // Signed out here, or from one of the owner's apps, which leaves a cookie that opens nothing.
  const signedOut = !native && !standing && (cookie !== undefined || request.cookies.has(SIGNED_OUT_COOKIE));
  // The development sign-in has no page to pick on: a confirmation comes straight back as the same person.
  const atProvider = !native && params.get("method") === null && ((await signInAtProvider()) || (confirming !== null && (await authProvider()).id === "mock"));
  if (!atProvider && (!method || !allowed)) {
    if (native) return native.fail("method");
    // No method, or one this instance doesn't offer: go to the sign-in screen to choose.
    const url = new URL("/sign-in", origin);
    const next = params.get("next");
    if (next) url.searchParams.set("next", next);
    // Someone asked to sign in again still is, once they have picked how.
    if (fresh) url.searchParams.set("fresh", "1");
    return NextResponse.redirect(url);
  }
  // The test sign-in answers only where the public can't reach (`testSignInRefused`).
  if (await testSignInRefused(request)) {
    if (native) return native.fail("method");
    return NextResponse.redirect(new URL("/sign-in?error=test_only", origin));
  }
  const email = params.get("email")?.trim();
  const state = randomBytes(16).toString("base64url");
  const codeVerifier = randomBytes(32).toString("base64url");
  const redirectUri = new URL("/auth/callback", origin).toString();
  // The theme on the person's screen: the app's cookie, or what a native app says.
  const asked = params.get("theme") ?? request.cookies.get(THEME_COOKIE)?.value;
  const theme = asked === "light" || asked === "dark" ? asked : undefined;
  const next = returnPath(params.get("next"));
  const app = await appBeyond(next, origin);
  const target = await (await authProvider()).authorizationUrl({ redirectUri, state, codeVerifier, ...(method ? { method } : {}), ...(email ? { email } : {}), ...(forConsole || fresh || signedOut ? { fresh: true } : {}), ...(confirming?.email ? { confirming: confirming.email } : {}), ...(change ? { change } : {}), ...(theme ? { theme } : {}), ...(app ? { app: app.name } : {}) });
  const response = NextResponse.redirect(new URL(target, origin));
  const invitation = invitationIn(next);
  const personInvitation = personInvitationIn(next);
  const flow: { state: string; codeVerifier: string; next: string; invitation?: string; personInvitation?: string; change?: SignInChange["kind"]; native?: NativeFlow } = {
    state,
    codeVerifier,
    next,
    // A sign-in that began on an invitation's page carries it, so a closed instance lets its person in.
    ...(invitation ? { invitation } : {}),
    ...(personInvitation ? { personInvitation } : {}),
    ...(change ? { change: change.kind } : {}),
    ...(native ? { native: native.flow } : {}),
  };
  response.cookies.set(FLOW_COOKIE, seal(flow, sessionSecret()), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 });
  return response;
}
