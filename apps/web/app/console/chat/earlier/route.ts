import { consoleChat } from "@/lib/console-chat";
import { requireOperator } from "@/lib/operator/client";

export const dynamic = "force-dynamic";

/** The chats someone has had in the console, newest first. */
export async function GET(): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    await requireOperator();
  } catch {
    return new Response(null, { status: 404, headers });
  }
  return Response.json((await (await consoleChat()).listConversations()).data, { headers });
}
