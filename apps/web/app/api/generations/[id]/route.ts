import { api } from "@/lib/api";
import { getSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/**
 * Something the signed-in person asked for in the Playground, to follow it. An address and not a server action, because
 * an action belongs to the page it was called from, and this goes on being asked after they have left that page. It is
 * read in the account they are working in, so someone else's isn't found.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  if (!(await getSession())) return new Response(null, { status: 401, headers });
  return Response.json((await (await api()).getGeneration((await context.params).id)).data, { headers });
}
