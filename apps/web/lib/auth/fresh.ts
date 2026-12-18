/** How recent the provider's own sign-in must be for what asks for a new one: enrolling a phone for the console, joining the team. */
export const FRESH_SECONDS = 300;

/** Whether a sign-in the provider timed is recent enough. One it didn't time never is. */
export function isFresh(authenticatedAt: number | null | undefined, now: number = Date.now()): boolean {
  return typeof authenticatedAt === "number" && Math.abs(now / 1000 - authenticatedAt) <= FRESH_SECONDS;
}

/** How recent a sign-in must be before the console changes anything. Reading asks for none. */
export const CHANGE_HOURS = 8;

/**
 * Whether a session's sign-in is recent enough for an operator's change. A session lasts for as long as it is
 * used, so this is what stands between a browser left open and the instance's money, keys and team. A
 * provider that doesn't say when the person signed in is taken to mean when the session began.
 */
export function mayChange(session: { authenticatedAt?: number | null; startedAt: number }, now: number = Date.now()): boolean {
  return now / 1000 - (session.authenticatedAt ?? session.startedAt) <= CHANGE_HOURS * 3600;
}

/** What someone whose sign-in is too old for a change is told. */
export const SIGN_IN_AGAIN = `Sign in again to change this. The console asks for a sign-in from the last ${CHANGE_HOURS} hours before it changes anything.`;

/** Where a signed-in person signs in again, to come back to the page they were on. */
export const signInAgainPath = (next: string): string => `/auth/start?fresh=1&next=${encodeURIComponent(next)}`;
