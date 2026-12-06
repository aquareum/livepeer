import type { Role, Session } from "./types";

export type Access = "allow" | "sign-in" | "forbidden";

/** Paths nobody needs a session for, on any instance: the way in, and an invitation's own page. */
const OPEN = [
  /^\/sign-in$/,
  /^\/auth\//,
  /^\/api\/health$/,
  // An invitation to the team can be read signed out; joining asks for a sign-in.
  /^\/join\/operator\/[^/]+$/,
  // So can a link for new people: using it is signing in.
  /^\/invite\/[^/]+$/,
];

/**
 * Paths a guest may look around. Home, the studio, the public characters, their own (empty) library and
 * the developer docs. Doing anything asks them to sign in (`lib/actions.ts`). Pages that only make sense
 * for an account (chats, settings, keys, creating or calling a character) still need one.
 */
const LOOK_AROUND = [
  /^\/$/,
  /^\/studio(\/[^/]+)?$/,
  /^\/characters$/,
  /^\/characters\/(?!new$)[^/]+$/,
  /^\/library$/,
  /^\/developers$/,
  /^\/developers\/(models|examples|playground)(\/.*)?$/,
];

export interface GuardOptions {
  /**
   * Whether someone with no session may look around (`guestsMayLook`). True unless said otherwise. An
   * instance with no user app that isn't taking new accounts says false, and shows a stranger nothing.
   */
  guests?: boolean;
  now?: number;
}

/** Which role a path needs: operator for the console, a signed-in user for everything else. */
export function requiredRole(pathname: string, { guests = true }: Pick<GuardOptions, "guests"> = {}): Role | null {
  if (OPEN.some((pattern) => pattern.test(pathname))) return null;
  if (guests && LOOK_AROUND.some((pattern) => pattern.test(pathname))) return null;
  if (pathname === "/operator" || pathname.startsWith("/operator/")) return "operator";
  return "user";
}

/** The role guard. Operators can use the user app; users cannot reach the console. */
export function checkAccess(pathname: string, session: Pick<Session, "role" | "expiresAt"> | null, { guests = true, now = Date.now() }: GuardOptions = {}): Access {
  const needed = requiredRole(pathname, { guests });
  if (needed === null) return "allow";
  if (!session || session.expiresAt * 1000 <= now) return "sign-in";
  if (needed === "operator" && session.role !== "operator") return "forbidden";
  return "allow";
}
