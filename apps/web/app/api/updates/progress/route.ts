import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { operatorRoleOf } from "@/lib/operator/client";
import { updateStanding } from "@/lib/updates";

export const dynamic = "force-dynamic";

/** How the update under way is going, for the console's page that follows it while the version that drew it is replaced (`docs/updates.md`). */
export async function GET(): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  if (!(await operatorRoleOf(await getSession()))) return new NextResponse(null, { status: 403, headers });
  return NextResponse.json({ install: await updateStanding() }, { headers });
}
