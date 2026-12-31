import { operatorApi, requireOperator } from "@/lib/operator/client";
import { statementSheet } from "@/lib/operator/statement-sheet";
import { readStatement } from "@/lib/operator/statements";
import { sheetResponse } from "@/lib/spreadsheet";

export const dynamic = "force-dynamic";

/** A month's statement as a spreadsheet, once the month has ended. */
export async function GET(_request: Request, { params }: { params: Promise<{ month: string }> }): Promise<Response> {
  const allowed = await requireOperator().then(() => true, () => false);
  const statement = allowed ? await readStatement(await operatorApi(), (await params).month) : null;
  if (!statement || statement.data.open) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return sheetResponse(`statement-${statement.data.month}.csv`, statementSheet(statement.data));
}
