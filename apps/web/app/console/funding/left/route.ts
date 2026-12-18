import { requireOperator } from "@/lib/operator/client";
import { keptStanding } from "@/lib/operator/funding";

export const dynamic = "force-dynamic";

/** What is left to pay the network with, for the admin's sidebar, which stays while its pages change. */
export async function GET(): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    await requireOperator();
  } catch {
    return new Response(null, { status: 404, headers });
  }
  // Funding and Home say why it couldn't be read. Here there is only no figure.
  return keptStanding().then((standing) => Response.json(standing, { headers }), () => new Response(null, { status: 503, headers }));
}
