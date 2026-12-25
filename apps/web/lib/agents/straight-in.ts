import "server-only";

import { suspended } from "../api-keys";
import { agentConnections } from ".";
import type { AgentRequest } from "./request";
import { trustedApps } from "./trusted";

/**
 * The code for a person signing in to an app its owner trusts, who isn't asked first. Null for any other app, which
 * is. The code only ever goes to the address the owner entered, so a request that someone else wrote gains them nothing.
 */
export async function straightIn({ audience, clientId, codeChallenge, redirectUri }: AgentRequest, { userId, name, email }: { userId: string; name: string; email: string | null }): Promise<string | null> {
  const app = audience === "api" ? await trustedApps().at(redirectUri) : null;
  if (!app) return null;
  try {
    return await agentConnections().approve({ userId, clientId, name: app.name, redirectUri, codeChallenge, held: await suspended(userId), limitCredits: null, audience, trusted: { appId: app.id, person: { name, email } } });
  } catch (cause) {
    // An owner removed the app between it being looked up and the connection being written, which refers to it.
    if (!(await trustedApps().at(redirectUri))) return null;
    throw cause;
  }
}
