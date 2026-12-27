import { NextResponse } from "next/server";

import { walletOrder } from "@/lib/operator/clearinghouse";

export const dynamic = "force-dynamic";

/**
 * What the program that has the paying wallet is to do with its ETH: `on`, `back` or `again` (packages/cli/lib/set-aside.mjs).
 * Anyone may read it. It says whether this instance's jobs are stopped, which Arbitrum One shows everyone, and nothing can be
 * changed from here.
 */
export async function GET(): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const order = await walletOrder();
  return order ? NextResponse.json(order, { headers }) : new NextResponse("This instance is on sample data", { status: 503, headers });
}
