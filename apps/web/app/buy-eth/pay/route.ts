import { clientAddress } from "@/lib/auth/test-sign-in";
import { BUY_ETH_PATH, ethSeller, purchaseOf } from "@/lib/buy-eth";
import { moonPayLink } from "@/lib/buy-eth/moonpay";
import { payPretend } from "@/lib/operator/clearinghouse";
import { requireOperator } from "@/lib/operator/client";
import { origin } from "@/lib/origin";

/**
 * Sends the buyer on to pay. The link is made when they press, since it opens only from the address they press it from.
 * On sample data nothing is sold: the sample wallet is filled, for whoever may manage its money.
 */
export async function POST(request: Request): Promise<Response> {
  const seller = ethSeller();
  if (!seller) return new Response("Not found", { status: 404 });
  const purchase = purchaseOf(await request.formData().catch(() => new FormData()), seller);
  const go = (url: string) => new Response(null, { status: 303, headers: { Location: url, "Cache-Control": "no-store" } });
  if (!purchase) return go(BUY_ETH_PATH);
  const done = `${BUY_ETH_PATH}/done`;
  if (seller.kind === "pretend" || purchase.address === null) {
    const owner = await requireOperator("manage_grants").catch(() => null);
    if (owner && purchase.address === null) await payPretend(purchase.usd);
    return go(done);
  }
  return go(moonPayLink({ usd: purchase.usd, address: purchase.address, ip: clientAddress(request.headers), returnUrl: `${await origin()}${done}` }, seller.keys));
}
