import { modeOf } from "@livepeer/config";
import { agentSkill } from "@livepeer/user-app/connect-skill";
import type { NextRequest } from "next/server";

import { instance } from "@/lib/instance";
import { publicOrigin } from "@/lib/public-api/instance";

export const dynamic = "force-dynamic";

/** This instance's skill, for an agent that is about to connect or make something. Not served with the MCP server off (`surfacePathServed`). */
export async function GET(request: NextRequest) {
  const config = await instance();
  if (!config.surfaces.mcp) return new Response("Not found", { status: 404 });
  const body = agentSkill({ origin: await publicOrigin(request), instanceName: config.name, sells: modeOf(config) === "merchant", studio: config.surfaces.app, api: config.surfaces.api });
  return new Response(body, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" } });
}
