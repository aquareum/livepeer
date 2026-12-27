import "server-only";

import { suspended } from "../api-keys";
import { agentConnections } from ".";
import type { AgentRequest } from "./request";
import { STUDIO_APP_ID } from "./store";
import { appAt } from "./trusted";

/**
 * The code for a person signing in to an app its owner trusts, who isn't asked anything. Null for any other app, which
 * can't sign people in. The code only ever goes to the address the owner entered, so a request that someone else wrote gains them nothing.
 */
export async function straightIn({ clientId, codeChallenge, redirectUri }: AgentRequest, { id, userId, name, email, workspaceId = null }: { id: string; userId: string; name: string; email: string | null; workspaceId?: string | null | undefined }, origin: string): Promise<string | null> {
  const app = await appAt(redirectUri, origin);
  if (!app) return null;
  try {
    return await agentConnections().approve({ userId, clientId, name: app.name, redirectUri, codeChallenge, held: await suspended(userId), limitCredits: null, dailyLimitCredits: null, audience: "api", trusted: { appId: app.id, person: { name, email }, browserSessionId: id, workspaceId: app.id === STUDIO_APP_ID ? workspaceId : null } });
  } catch (cause) {
    // An owner removed the app between it being looked up and the connection being written, which refers to it.
    if (!(await appAt(redirectUri, origin))) return null;
    throw cause;
  }
}
