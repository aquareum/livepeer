import { hereZone } from "@livepeer/api-client";

import { consoleWeek } from "@/lib/console-chat/week";
import { buildReaderClient, requireOperator } from "@/lib/operator/client";
import { readerZone } from "@/lib/reader-zone";

export const dynamic = "force-dynamic";

/** The last seven days of jobs, for the chat to draw. */
export async function GET(): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    await requireOperator();
  } catch {
    return new Response(null, { status: 404, headers });
  }
  const zone = (await readerZone()) ?? hereZone();
  return Response.json(await consoleWeek(await buildReaderClient(zone), zone), { headers });
}
