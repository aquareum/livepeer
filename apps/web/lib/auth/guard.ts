import type { Role, Session } from "./types";

export type Access = "allow" | "sign-in" | "forbidden";

/** Paths nobody needs a session for, on any instance: the way in, and an invitation's own page. */
const OPEN = [
  /^\/sign-in$/,
  /^\/auth\//,
  /^\/api\/health$/,
  // How an agent finds out where to sign someone in.
  /^\/\.well-known\/oauth-/,
  // What an agent reads to connect: it has no session yet.
  /^\/skill\.md$/,
  // What an agent reads to set up an instance of someone's own.
  /^\/setup\.md$/,
  /^\/setup-by-hand$/,
  // Where an owner of another instance buys ETH by card. They have no account on this one.
  /^\/buy-eth(\/pay|\/done)?$/,
  // An invitation to the team can be read signed out; joining asks for a sign-in.
  /^\/join\/operator\/[^/]+$/,
  // So can a link for new people: using it is signing in.
  /^\/invite\/[^/]+$/,
  // The page sends someone signed out on itself: to the method whose button they pressed in the app, where they did.
  /^\/connect\/approve$/,
];

/**
 * Paths a guest may look around: the developer docs. Doing anything asks them to sign in (`lib/actions.ts`). Pages that
 * only make sense for an account still need one. Studio's pages are its own to guard (`apps/studio/lib/paths.ts`).
 */
const LOOK_AROUND = [
  /^\/developers$/,
  /^\/developers\/(models|playground)(\/.*)?$/,
];

export interface GuardOptions {
  /**
   * Whether someone with no session may look around (`guestsMayLook`). True unless said otherwise. An
   * instance with no user app that isn't taking new accounts says false, and shows a stranger nothing.
   */
  guests?: boolean;
  /** Whether a path in the admin needs a role. True unless said otherwise: the host answers from the mode (`lib/admin-paths.ts`). */
  adminNeedsRole?: boolean;
  now?: number;
}

/** Which role a path needs: operator for the admin, a signed-in user for everything else. */
export function requiredRole(pathname: string, { guests = true, adminNeedsRole = true }: Pick<GuardOptions, "guests" | "adminNeedsRole"> = {}): Role | null {
  if (OPEN.some((pattern) => pattern.test(pathname))) return null;
  if (guests && LOOK_AROUND.some((pattern) => pattern.test(pathname))) return null;
  if (pathname === "/console" || pathname.startsWith("/console/")) return adminNeedsRole ? "operator" : "user";
  return "user";
}

/** The role guard. Operators can use the user app; users reach only the admin pages that need no role. */
export function checkAccess(pathname: string, session: Pick<Session, "role" | "expiresAt"> | null, { guests = true, adminNeedsRole = true, now = Date.now() }: GuardOptions = {}): Access {
  const needed = requiredRole(pathname, { guests, adminNeedsRole });
  if (needed === null) return "allow";
  if (!session || session.expiresAt * 1000 <= now) return "sign-in";
  if (needed === "operator" && session.role !== "operator") return "forbidden";
  return "allow";
}
