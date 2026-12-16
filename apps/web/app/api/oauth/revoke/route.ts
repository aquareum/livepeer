import { NextResponse, type NextRequest } from "next/server";

import { agentConnections } from "@/lib/agents";

export const dynamic = "force-dynamic";

/** An agent signs itself out (RFC 7009). A token that opens nothing is answered the same way. */
export async function POST(request: NextRequest) {
  const token = new URLSearchParams(await request.text()).get("token");
  if (token) await agentConnections().end(token);
  return new NextResponse(null, { status: 200, headers: { "Cache-Control": "no-store" } });
}
