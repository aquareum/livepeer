import { NextResponse, type NextRequest } from "next/server";

import { agentConnections } from "@/lib/agents";
import { clientOf } from "@/lib/agents/clients";
import { GrantRefused, type AgentTokens } from "@/lib/agents/connections";
import { isForThisServer } from "@/lib/agents/request";
import { sessionSecret } from "@/lib/auth/session";
import { publicOrigin } from "@/lib/public-api/instance";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store" };
const refuse = (error: string, description: string, status = 400) => NextResponse.json({ error, error_description: description }, { status, headers: HEADERS });

/** Where an agent trades its code for tokens, and a refresh token for the next ones. */
export async function POST(request: NextRequest) {
  const form = new URLSearchParams(await request.text());
  const field = (name: string) => form.get(name) ?? "";
  const clientId = form.get("client_id");
  // An id from before the instance's secret was changed opens nothing: the agent registers again.
  if (clientId !== null && !clientOf(clientId, sessionSecret())) return refuse("invalid_client", "This client isn't registered here.", 401);
  if (!isForThisServer(form.get("resource"), await publicOrigin(request))) return refuse("invalid_target", "Tokens are only given for this instance's MCP server.");
  try {
    let tokens: AgentTokens;
    switch (field("grant_type")) {
      case "authorization_code":
        if (clientId === null) return refuse("invalid_request", "client_id is required.");
        tokens = await agentConnections().redeem({ code: field("code"), verifier: field("code_verifier"), clientId, redirectUri: field("redirect_uri") });
        break;
      case "refresh_token":
        tokens = await agentConnections().refresh({ refreshToken: field("refresh_token"), clientId });
        break;
      default:
        return refuse("unsupported_grant_type", "Use authorization_code or refresh_token.");
    }
    return NextResponse.json({ access_token: tokens.accessToken, token_type: "Bearer", expires_in: tokens.expiresIn, refresh_token: tokens.refreshToken }, { headers: HEADERS });
  } catch (cause) {
    if (cause instanceof GrantRefused) return refuse(cause.code, cause.message);
    throw cause;
  }
}
