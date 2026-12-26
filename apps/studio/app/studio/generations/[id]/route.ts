import { accessToken, generation, signedOut } from "@/lib/api";

const HEADERS = { "Cache-Control": "no-store" };

/** Something the signed-in person asked for in Create, to follow it from any page. The instance only finds it for whoever it belongs to. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (!(await accessToken())) return new Response(null, { status: 401, headers: HEADERS });
  try {
    return Response.json(await generation((await params).id), { headers: HEADERS });
  } catch (cause) {
    return new Response(null, { status: signedOut(cause) ? 401 : 502, headers: HEADERS });
  }
}
