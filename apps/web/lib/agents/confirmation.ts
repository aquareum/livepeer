import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import { FRESH_SECONDS, KEY_MINUTES, isFresh, signInAgainPath } from "../auth/fresh";
import { seal, unseal } from "../auth/seal";
import type { Session } from "../auth/types";
import { browserSessions } from "../browser-sessions";
import { hostedStudio } from "../hosted-studio";
import { studioCallback } from "../studio-app";
import { isDesktopStudio } from "./desktop-studio";
import type { AgentRequest } from "./request";
import { DESKTOP_APP_ID, STUDIO_APP_ID, type AgentRecord } from "./store";

/**
 * Confirming who it is before Studio makes an API key (`docs/api-keys.md`, section 17). Studio sends its person here as it
 * does to sign them in, with `purpose=confirm`. They sign in again, and Studio takes back a code that says so and opens nothing
 * else. It hands that in with the token it has already, so who is signed in there and where they work stay as they are.
 */

/** Whether a connection is Livepeer's own Studio: the instance's, the one on people's computers, or the one for any gateway. No other app, an owner's own included, touches API keys. */
export const isStudio = ({ trustedAppId, redirectUri }: Pick<AgentRecord, "trustedAppId" | "redirectUri">): boolean =>
  trustedAppId !== null && (trustedAppId === STUDIO_APP_ID || trustedAppId === DESKTOP_APP_ID || redirectUri === hostedStudio()?.redirectUri);

/** Whether someone may be sent back to an address to say they confirmed. One anyone could have put there gets nothing. */
export const mayConfirmAt = (redirectUri: string, origin: string): boolean => redirectUri === studioCallback(origin) || isDesktopStudio(redirectUri) || redirectUri === hostedStudio()?.redirectUri;

/** When the browser's person last signed in. A provider that doesn't say is taken to mean when the session began. */
const signedInAt = ({ authenticatedAt, startedAt }: Pick<Session, "authenticatedAt" | "startedAt">): number => authenticatedAt ?? startedAt;

/** Where to send someone whose sign-in is too old to confirm anything. Null when it is recent, and "refused" when they are back from there and it still isn't. */
export function confirmFirst(params: URLSearchParams, session: Pick<Session, "authenticatedAt" | "startedAt">): string | "refused" | null {
  if (isFresh(signedInAt(session))) return null;
  if (params.has("asked")) return "refused";
  const again = new URLSearchParams(params);
  again.set("asked", "1");
  return signInAgainPath(`/connect/approve?${again}`);
}

interface Confirmation {
  t: "confirmation";
  /** Who it was. */
  u: string;
  /** When they signed in, in seconds. A code used twice says the same again. */
  a: number;
  c: string;
}

export const confirmationCode = ({ codeChallenge }: Pick<AgentRequest, "codeChallenge">, session: Pick<Session, "userId" | "authenticatedAt" | "startedAt">, secret: string): string => {
  const said: Confirmation = { t: "confirmation", u: session.userId, a: signedInAt(session), c: codeChallenge };
  return seal(said, secret);
};

/** Who a code says confirmed, and when. Null for one that isn't ours, has run out, or was asked for by another app. */
export function confirmationIn(code: string, verifier: string, secret: string, now: number = Date.now()): { userId: string; at: number } | null {
  const said = unseal<Confirmation>(code, secret);
  // Long enough for a sign-in that was just recent enough, and the question after it.
  if (said?.t !== "confirmation" || now / 1000 - said.a > FRESH_SECONDS * 2) return null;
  const [given, asked] = [createHash("sha256").update(verifier).digest("base64url"), said.c].map((value) => Buffer.from(value));
  return given && asked && given.length === asked.length && timingSafeEqual(given, asked) ? { userId: said.u, at: said.a } : null;
}

/** Until when the person in a session can make a key without confirming first. Null when they have to. */
export async function confirmedUntil(sessionId: string, now: number = Date.now()): Promise<string | null> {
  const until = ((await browserSessions().confirmed(sessionId)) + KEY_MINUTES * 60) * 1000;
  return until > now ? new Date(until).toISOString() : null;
}
