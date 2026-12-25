import { NextResponse, type NextRequest } from "next/server";

import { agentConnections } from "@/lib/agents";
import { browserSessions } from "@/lib/browser-sessions";

export const dynamic = "force-dynamic";

/**
 * An agent signs itself out (RFC 7009). A token that opens nothing is answered the same way. Signing out of an owner's
 * own app signs that browser out here too, and so out of every other: otherwise whoever sat down next would be let straight back in.
 */
export async function POST(request: NextRequest) {
  const token = new URLSearchParams(await request.text()).get("token");
  const from = token ? await agentConnections().end(token) : null;
  if (from) await browserSessions().revoke(from.userId, from.browserSessionId);
  return new NextResponse(null, { status: 200, headers: { "Cache-Control": "no-store" } });
}
