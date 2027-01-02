import "server-only";

import { workspaceOf } from "./api";
import { getSession } from "./auth/session";

/**
 * Whose conversations on this device a page belongs with: the person, in the account they're working in. Two
 * people on one browser, or one person in two accounts, never see each other's.
 */
export async function deviceAccount(): Promise<string> {
  const session = await getSession();
  if (!session) return "guest";
  // Their own workspace has their own id, and its conversations keep the name they had before there were workspaces.
  const workspace = await workspaceOf(session);
  return `${session.userId}:${workspace && workspace !== session.userId ? workspace : "personal"}`;
}
