import { NextResponse, type NextRequest } from "next/server";

import { audienceAddress } from "@/lib/agents/audience";
import { instance } from "@/lib/instance";
import { publicOrigin } from "@/lib/public-api/instance";

export const dynamic = "force-dynamic";

/**
 * What an agent or an app reads first (RFC 9728): the address its token is for, and who signs people in to it, which is
 * this instance. The end of this address says which is meant: `/api/v1` for an app, and the MCP server otherwise.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ path?: string[] }> }) {
  const forApi = (await context.params).path?.join("/") === "api/v1";
  if (forApi && !(await instance()).surfaces.api) return new NextResponse("Not found", { status: 404 });
  const origin = await publicOrigin(request);
  return NextResponse.json({ resource: audienceAddress(forApi ? "api" : "mcp", origin), authorization_servers: [origin], bearer_methods_supported: ["header"], resource_name: (await instance()).name });
}
