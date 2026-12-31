import { dateIn, stepsOf } from "@livepeer/api-client";
import { rangeOf } from "@livepeer/console";
import type { NextRequest } from "next/server";

import { operatorApi, requireOperator } from "@/lib/operator/client";
import { accountRows, costsView, daysOf, modelRows } from "@/lib/operator/cost-rows";
import { costSheet } from "@/lib/operator/cost-sheet";
import { readerZone } from "@/lib/reader-zone";
import { sheetName, sheetResponse, zoneOf } from "@/lib/spreadsheet";

export const dynamic = "force-dynamic";

/** The table on Costs as a spreadsheet, by model, customer or team over the range chosen. It has every account, where the page has the latest used. */
export async function GET(request: NextRequest): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const allowed = await requireOperator().then(() => true, () => false);
  if (!allowed) return new Response(null, { status: 404, headers });
  const search = request.nextUrl.searchParams;
  const range = rangeOf(search.get("range") ?? undefined) ?? "month";
  const zone = zoneOf(search, await readerZone());
  const now = new Date();
  const days = daysOf(range, zone, now);
  const client = await operatorApi();
  const { by, team, rowsMarkup } = await costsView(client, search.get("by") ?? undefined);
  const { rows, unread } = by === "model" ? { rows: modelRows((await client.getSales(days)).data, rowsMarkup), unread: [] } : await accountRows(client, { by, days, team, markup: rowsMarkup, most: Infinity });
  const from = stepsOf(range, zone, now)[0] as Date;
  return sheetResponse(sheetName(`costs-by-${by}`, zone, { from: from.toISOString() }, now), costSheet({ rows, unread, by, selling: rowsMarkup !== null, from: dateIn(zone, from), to: dateIn(zone, now) }));
}
