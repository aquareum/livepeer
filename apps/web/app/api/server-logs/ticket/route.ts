import { NextResponse, type NextRequest } from "next/server";

import { ticketIsOurs } from "@/lib/server-logs/ticket";

export const dynamic = "force-dynamic";

/** Longer than any question a helper asks. */
const LARGEST = 1024;

/**
 * Whether a ticket is one this instance wrote for a program (`docs/server-logs.md`). The helper beside the program asks
 * before it shows the console that program's log, or restarts it. Anyone may ask: it says yes only to a ticket they already hold.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  if (Number(request.headers.get("content-length") ?? LARGEST + 1) > LARGEST) return new NextResponse(null, { status: 413, headers });
  const asked = (await request.json().catch(() => null)) as { program?: unknown; action?: unknown; ticket?: unknown } | null;
  const ours = typeof asked?.program === "string" && typeof asked.action === "string" && typeof asked.ticket === "string" && ticketIsOurs(asked.program, asked.action, asked.ticket);
  return new NextResponse(null, { status: ours ? 204 : 403, headers });
}
