import { readFile } from "node:fs/promises";
import path from "node:path";

import { operatorApi, requireOperator } from "@/lib/operator/client";
import { markOf, statementPdf } from "@/lib/operator/statement-pdf";
import { readStatement } from "@/lib/operator/statements";
import { instance } from "@/lib/instance";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store" };

/** The instance's wordmark, or the one this ships with where it has the name to go with it. Null where its name is set in type. */
async function wordmark(logo: string | undefined): Promise<string | null> {
  if (!logo) return null;
  if (logo.trimStart().startsWith("<svg")) return logo;
  const own = /^\/brand\/([\w-]+\.svg)$/.exec(logo)?.[1];
  return own ? readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "public/brand", own), "utf8").catch(() => null) : null;
}

/** A month's statement as a PDF, once the month has ended. */
export async function GET(_request: Request, { params }: { params: Promise<{ month: string }> }): Promise<Response> {
  const allowed = await requireOperator().then(() => true, () => false);
  if (!allowed) return new Response(null, { status: 404, headers: HEADERS });
  const { month } = await params;
  try {
    const [statement, config] = await Promise.all([operatorApi().then((client) => readStatement(client, month)), instance()]);
    if (!statement || statement.data.open) return new Response(null, { status: 404, headers: HEADERS });
    const file = await statementPdf(statement.data, { name: config.name, mark: markOf(await wordmark(config.logo?.wordmark)) });
    return new Response(new Uint8Array(file), { headers: { ...HEADERS, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="statement-${month}.pdf"` } });
  } catch (cause) {
    console.error(`[statements] the PDF for ${month} couldn't be made: ${cause instanceof Error ? cause.message : "unknown"}`);
    return new Response("The statement couldn't be made. Try again in a minute.", { status: 503, headers: HEADERS });
  }
}
