import { NextResponse, type NextRequest } from "next/server";

import { LONGEST_REPORT, takeReport } from "@/lib/operator/clearinghouse";

export const dynamic = "force-dynamic";

/**
 * Where `./livepeer clearinghouse` says how far it has got, for the console's page to follow. It is signed with the
 * instance's own secret. To anyone else, and anywhere but in the bundle, there is no such page.
 */
export async function POST(request: NextRequest) {
  // The command always says how long its report is. Anything longer, or that doesn't say, is never read.
  const taken = Number(request.headers.get("content-length") ?? Infinity) <= LONGEST_REPORT && (await takeReport(request.headers, await request.text()));
  return taken ? new NextResponse(null, { status: 204 }) : new NextResponse("Not found", { status: 404 });
}
