import { NextResponse, type NextRequest } from "next/server";

import { takeReport } from "@/lib/operator/clearinghouse";

export const dynamic = "force-dynamic";

/**
 * Where `./livepeer clearinghouse` says how far it has got, for the console's page to follow. It is signed with the
 * instance's own secret. To anyone else, and anywhere but in the bundle, there is no such page.
 */
export async function POST(request: NextRequest) {
  return (await takeReport(request.headers, await request.text())) ? new NextResponse(null, { status: 204 }) : new NextResponse("Not found", { status: 404 });
}
