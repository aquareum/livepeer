import { operatorApi, requireOperator } from "@/lib/operator/client";
import { statementSheet } from "@/lib/operator/statement-sheet";
import { readStatement } from "@/lib/operator/statements";
import { sheetResponse } from "@/lib/spreadsheet";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store" };

/** A month's statement as a spreadsheet, once the month has ended. */
export async function GET(_request: Request, { params }: { params: Promise<{ month: string }> }): Promise<Response> {
  const allowed = await requireOperator().then(() => true, () => false);
  if (!allowed) return new Response(null, { status: 404, headers: HEADERS });
  const { month } = await params;
  try {
    const statement = await readStatement(await operatorApi(), month);
    if (!statement || statement.data.open) return new Response(null, { status: 404, headers: HEADERS });
    return sheetResponse(`statement-${statement.data.month}.csv`, statementSheet(statement.data));
  } catch (cause) {
    console.error(`[statements] the spreadsheet for ${month} couldn't be made: ${cause instanceof Error ? cause.message : "unknown"}`);
    return new Response("The statement couldn't be made. Try again in a minute.", { status: 503, headers: HEADERS });
  }
}
