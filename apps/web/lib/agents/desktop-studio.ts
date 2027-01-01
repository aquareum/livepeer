import "server-only";

import { appLabel } from "@livepeer/ui/browser-label";

import { agentConnections } from ".";
import { suspended } from "../api-keys";
import type { Session } from "../auth/types";
import { browserSessions } from "../browser-sessions";
import type { AgentRequest } from "./request";
import { trustedApps } from "./trusted";

/**
 * Livepeer Studio on someone's own computer (`docs/desktop.md`). Every instance that serves Studio takes it, and no owner has to
 * list it, as with the app on phones. Any program on a computer could answer at this address, so it is never let
 * straight in: its person is asked every time.
 */
export const isDesktopStudio = (redirectUri: string): boolean => {
  const url = URL.canParse(redirectUri) ? new URL(redirectUri) : null;
  return url?.protocol === "http:" && url.hostname === "127.0.0.1" && url.pathname === "/studio/signed-in" && !url.search && !url.hash && !url.username && !url.password;
};

/**
 * The code for a person who said yes on the approval page. The app gets a session of its own, so it is listed with their
 * browsers and can be signed out from there, and signing out of it leaves the browser they said yes in alone.
 */
export async function letDesktopIn({ clientId, codeChallenge, redirectUri }: AgentRequest, { userId, name, email, authenticatedAt = null, builderKey, workspaceId = null }: Session, userAgent: string | null): Promise<string> {
  const { id: appId, name: app } = await trustedApps().desktop();
  const { session } = await browserSessions().start({ identity: { userId, name, email, role: "user" }, authenticatedAt, builderKey: builderKey ?? null, label: appLabel(app, userAgent) });
  return agentConnections().approve({ userId, clientId, name: app, redirectUri, codeChallenge, held: await suspended(userId), limitCredits: null, dailyLimitCredits: null, audience: "api", trusted: { appId, person: { name, email }, browserSessionId: session.id, workspaceId } });
}
