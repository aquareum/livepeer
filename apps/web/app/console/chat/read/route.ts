import { consoleChat } from "@/lib/console-chat";
import { withAnswers } from "@/lib/console-chat/offered";
import { requireOperator } from "@/lib/operator/client";

export const dynamic = "force-dynamic";

/** One chat, with what has been made in it as it stands now. Null when there is no such chat, or it is someone else's. */
export async function GET(request: Request): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    await requireOperator();
  } catch {
    return new Response(null, { status: 404, headers });
  }
  const client = await consoleChat();
  const conversation = (await client.getConversation(new URL(request.url).searchParams.get("id") ?? "")).data;
  if (!conversation) return Response.json(null, { headers });
  const ids = conversation.messages.flatMap((message) => (message.role === "agent" ? message.generation_ids : []));
  const generations = (await Promise.all(ids.map((id) => client.getGeneration(id).then(({ data }) => data, () => null)))).filter((generation) => generation !== null);
  return Response.json({ conversation: await withAnswers(conversation), generations }, { headers });
}
