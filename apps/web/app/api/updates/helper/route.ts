import { NextResponse, type NextRequest } from "next/server";

import { countBeingMade } from "@/lib/updates/count";
import { hear, isHelper, type HelperSays, type HelperStep } from "@/lib/updates/install";

export const dynamic = "force-dynamic";

const LARGEST = 4096;
const STEPS: readonly string[] = ["waiting", "building", "ready", "installing", "done", "went_back", "failed", "current"] satisfies HelperStep[];

/**
 * Where the helper that updates the Compose bundle asks what it may do and says how it is going (`docs/updates.md`). It is
 * given a version number and nothing else. Only something that can read the server's .env has its token.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  if (!isHelper(request.headers.get("authorization"))) return new NextResponse(null, { status: 403, headers });
  if (Number(request.headers.get("content-length") ?? LARGEST + 1) > LARGEST) return new NextResponse(null, { status: 413, headers });
  const said = (await request.json().catch(() => null)) as Partial<Record<keyof HelperSays, unknown>> | null;
  const version = typeof said?.version === "string" && /^\d+\.\d+\.\d+$/.test(said.version) ? said.version : undefined;
  if (typeof said?.step !== "string" || !STEPS.includes(said.step) || (said.version !== undefined && said.version !== null && !version)) return new NextResponse(null, { status: 400, headers });
  return NextResponse.json(await hear({ step: said.step as HelperStep, ...(version ? { version } : {}), ...(typeof said.why === "string" ? { why: said.why } : {}), videosCarryOn: said.videosCarryOn === true }, countBeingMade), { headers });
}
