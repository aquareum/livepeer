import type { ClearinghouseProgress } from "@livepeer/console";
import { operatorCan } from "@livepeer/api-client";

import { instance } from "@/lib/instance";
import { keptEthPrice, ownClearinghouse } from "@/lib/operator/clearinghouse";
import { requireOperator } from "@/lib/operator/client";

export const dynamic = "force-dynamic";

/** Where setting up payments has got to, for its page, which asks every few seconds. */
export async function GET(): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const standing = await requireOperator().catch(() => null);
  if (!standing || !operatorCan(standing.role, "manage_grants")) return new Response(null, { status: 404, headers });
  const { open, setup, address } = await ownClearinghouse(await instance());
  if (!open && !address) return new Response(null, { status: 404, headers });
  return Response.json({ setup, eth_usd: await keptEthPrice() } satisfies ClearinghouseProgress, { headers });
}
