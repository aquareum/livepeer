import { rangeOf } from "@livepeer/console";
import type { NextRequest } from "next/server";

import { requireOperator } from "@/lib/operator/client";
import { keptMoney } from "@/lib/operator/money";
import { readerZone } from "@/lib/reader-zone";

export const dynamic = "force-dynamic";

/** Home's chart over one range, so that changing it reads the chart and not the page again. */
export async function GET(request: NextRequest): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const range = rangeOf(request.nextUrl.searchParams.get("range") ?? undefined);
  const allowed = await requireOperator().then(() => true, () => false);
  if (!allowed || !range) return new Response(null, { status: 404, headers });
  return keptMoney(range, await readerZone()).then((money) => Response.json(money, { headers }), () => new Response(null, { status: 503, headers }));
}
