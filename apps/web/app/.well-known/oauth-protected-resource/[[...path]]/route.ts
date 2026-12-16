import { NextResponse, type NextRequest } from "next/server";

import { mcpAddress } from "@/lib/agents/request";
import { instance } from "@/lib/instance";
import { publicOrigin } from "@/lib/public-api/instance";

export const dynamic = "force-dynamic";

/** What an agent reads first (RFC 9728): the MCP server's address, and who signs people in to it, which is this instance. */
export async function GET(request: NextRequest) {
  const origin = await publicOrigin(request);
  return NextResponse.json({ resource: mcpAddress(origin), authorization_servers: [origin], bearer_methods_supported: ["header"], resource_name: (await instance()).name });
}
