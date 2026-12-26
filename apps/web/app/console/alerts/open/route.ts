import { requireOperator } from "@/lib/operator/client";
import { consoleNotices } from "@/lib/operator/notices";

export const dynamic = "force-dynamic";

/** What the bell in the console's frame holds. The frame stays while its pages change, so it asks for itself. */
export async function GET(): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    await requireOperator();
  } catch {
    return new Response(null, { status: 404, headers });
  }
  return Response.json(await consoleNotices(), { headers });
}
