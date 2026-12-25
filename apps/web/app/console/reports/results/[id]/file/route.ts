import { operatorCan } from "@livepeer/api-client";
import { NextResponse, type NextRequest } from "next/server";

import { getSession } from "@/lib/auth/session";
import { resultReports } from "@/lib/moderation";
import { operatorRoleOf } from "@/lib/operator/client";

export const dynamic = "force-dynamic";

/**
 * A reported picture or video, for the person deciding the report. A result is private to whoever made it, so
 * the role is checked on every request, and once the report is decided there is nothing here. The library's own
 * address, which works for anyone who has it, is never given out.
 */
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const role = await operatorRoleOf(await getSession());
  const address = role && operatorCan(role, "resolve_report") ? await resultReports().file((await context.params).id) : null;
  const headers = { "Cache-Control": "no-store" };
  return address ? new NextResponse(null, { status: 302, headers: { ...headers, Location: address } }) : new NextResponse(null, { status: 404, headers });
}
