import "server-only";

import { cookies } from "next/headers";

import { env, isDev } from "../env";
import { browserSessions } from "../browser-sessions";
import { instance } from "../instance";
import { operators } from "../operators";
import { desktopProvider, onePersons } from "./desktop";
import { mockProvider } from "./mock-provider";
import { oidcProvider } from "./oidc-provider";
import { mockMode, sessionSecret } from "./secret";
import type { AuthProvider, Identity, Session } from "./types";

export { mockMode, sessionSecret };

export const SESSION_COOKIE = "aq_session";
/** Studio's own cookie, which holds someone's sign-in there. Signed out of here is signed out of Studio. */
export const STUDIO_COOKIE = "studio_session";
/**
 * Left in a browser that was signed out. The identity provider may still have a session of its own there, and would let
 * whoever sits down next straight back in, so the next sign-in asks it to ask again (`/auth/start`). It names nobody.
 */
export const SIGNED_OUT_COOKIE = "aq_signed_out";
export const FLOW_COOKIE = "aq_auth_flow";

/**
 * Whether anyone can sign in here at all. The test sign-in runs only on sample data, so an instance on a live
 * engine whose config names no identity provider has no way in, and says so on its sign-in page.
 */
export async function signInConnected(): Promise<boolean> {
  const auth = (await instance()).auth;
  return isDev || mockMode() || onePersons() || (auth?.provider === "oidc" && !!auth.oidc);
}

/** The mock provider is available in development and mock-only mode, never to real end users. */
export async function authProvider(): Promise<AuthProvider> {
  if (onePersons()) return desktopProvider;
  const auth = (await instance()).auth;
  if (auth?.provider === "oidc" && auth.oidc) {
    const secret = env("OIDC_CLIENT_SECRET");
    return oidcProvider({ issuer: auth.oidc.issuer, clientId: auth.oidc.clientId, ...(auth.oidc.methodParam ? { methodParam: auth.oidc.methodParam } : {}), ...(auth.oidc.operatorClaim ? { operatorClaim: auth.oidc.operatorClaim } : {}), ...(secret ? { clientSecret: secret } : {}) });
  }
  if (!isDev && !mockMode()) {
    throw new Error('auth.provider is "mock", which is only available in development or with MOCK_ONLY=1.');
  }
  return mockProvider;
}

/**
 * Whether people pick how to sign in on the provider's own page, which the app then opens directly: the
 * bundle's own sign-in, whose page has every method and looks like the app's. In the desktop app there is nothing to pick.
 */
export async function signInAtProvider(): Promise<boolean> {
  if (onePersons()) return true;
  const auth = (await instance()).auth;
  return auth?.provider === "oidc" && auth.oidc?.signInPage === "provider";
}

/** How the session cookie is set. It outlasts any session: whether it still opens one is the server's word alone. */
export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 400 * 86_400,
} as const;
export const SIGNED_OUT_COOKIE_OPTIONS = { ...SESSION_COOKIE_OPTIONS, maxAge: 30 * 86_400 } as const;

/**
 * A new session for someone who has just signed in, and the token for their cookie. `operatorSource` says on
 * whose word they are an operator; `authenticatedAt` is when the provider says they actually signed in;
 * `builderKey` is their own engine key (`builderKeyFor`), or null when the instance has none to give;
 * `userAgent` is what the browser calls itself, from which its name in the person's list is made.
 */
export function startSession(identity: Identity, signedIn: { operatorSource?: Session["operatorSource"]; authenticatedAt?: number | null; builderKey: string | null; userAgent?: string | null }): Promise<{ token: string; session: Session }> {
  return browserSessions().start({ identity, ...signedIn });
}

/** The session a cookie's value opens, if it still stands. Using it moves its end on. */
export async function readSessionValue(value: string | undefined): Promise<Session | null> {
  return value ? browserSessions().find(value) : null;
}

/**
 * A session as it stands now. The session says who signed in; a place on the team that this instance granted
 * can be taken away while the session still stands, so it is read again here. Someone removed from the team
 * is a user from their next request.
 */
export async function current(session: Session | null): Promise<Session | null> {
  if (session?.role !== "operator" || session.operatorSource !== "grant") return session;
  if (await operators().granted(session.userId)) return session;
  const { operatorSource: _gone, ...rest } = session;
  return { ...rest, role: "user" };
}

export async function getSession(): Promise<Session | null> {
  return current(await readSessionValue((await cookies()).get(SESSION_COOKIE)?.value));
}

/** Keeps a change to the session: the person's standing, or the account they work in. */
export async function writeSession(session: Session): Promise<void> {
  await browserSessions().save(session);
}

/** Signs this browser out: the session ends on the server, and the cookie goes. */
export async function clearSession(): Promise<void> {
  const jar = await cookies();
  const value = jar.get(SESSION_COOKIE)?.value;
  if (value) await browserSessions().end(value);
  jar.delete(SESSION_COOKIE);
  jar.delete(STUDIO_COOKIE);
}
