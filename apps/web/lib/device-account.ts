import "server-only";

import { workspaceOf } from "./api";
import { getSession } from "./auth/session";

/**
 * Whose conversations on this device a page belongs with: the person, in the account they're working in. Two
 * people on one browser, or one person in two accounts, never see each other's.
 */
export async function deviceAccount(): Promise<string> {
  const session = await getSession();
  return session ? `${session.userId}:${(await workspaceOf(session)) ?? "personal"}` : "guest";
}
