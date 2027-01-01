import type { OperatorAction } from "@livepeer/api-client";

/** How recent the provider's own sign-in must be for what asks for a new one: enrolling a phone for the console, joining the team. */
export const FRESH_SECONDS = 300;

/** Whether a sign-in the provider timed is recent enough. One it didn't time never is. */
export function isFresh(authenticatedAt: number | null | undefined, now: number = Date.now()): boolean {
  return typeof authenticatedAt === "number" && Math.abs(now / 1000 - authenticatedAt) <= FRESH_SECONDS;
}

/** How long after someone confirmed it is them Studio can make or replace an API key for them (`docs/api-keys.md`, section 17). */
export const KEY_MINUTES = 15;

/** How recent a sign-in must be before a change that asks for one (`needsRecentSignIn`). Reading asks for none. */
export const CHANGE_HOURS = 8;

/**
 * Whether a session's sign-in is recent enough for an operator's change. A session lasts for as long as it is
 * used, so this is what stands between a browser left open and the instance's money, keys and team. A
 * provider that doesn't say when the person signed in is taken to mean when the session began. Confirming with
 * a passkey counts as well (`docs/confirm-in-place.md`), here and for making API keys in Studio, and nowhere else a recent sign-in is asked for.
 */
export function mayChange(session: { authenticatedAt?: number | null; confirmedAt?: number | null; startedAt: number }, now: number = Date.now()): boolean {
  return now / 1000 - Math.max(session.authenticatedAt ?? session.startedAt, session.confirmedAt ?? 0) <= CHANGE_HOURS * 3600;
}

/**
 * The changes an operator makes with any sign-in that still stands. Each is put right by making the opposite
 * change or asking again, and none touches money, keys, settings, the team or who may use the instance. Any
 * action that isn't named here asks for a recent sign-in, so a new one does until someone decides otherwise.
 */
const EVERYDAY: readonly OperatorAction[] = ["cancel_job", "close_finding", "resolve_report", "switch_capability"];

/** Whether a change asks for a recent sign-in. `lasting` is for one of an everyday kind that can't be undone. */
export const needsRecentSignIn = (action: OperatorAction, lasting = false): boolean => lasting || !EVERYDAY.includes(action);

/** What someone whose sign-in is too old for a change is told. */
export const SIGN_IN_AGAIN = `Sign in again to change this. The console asks for a sign-in from the last ${CHANGE_HOURS} hours before a change like this one.`;

/** Where a signed-in person signs in again, to come back to the page they were on. */
export const signInAgainPath = (next: string): string => `/auth/start?fresh=1&next=${encodeURIComponent(next)}`;
