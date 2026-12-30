import "server-only";

import { LEAST_CARD_USD } from "@livepeer/api-client";

import { env } from "../env";
import { BUY_ETH_PATH } from "../surfaces";
import type { MoonPayKeys } from "./moonpay";

export { BUY_ETH_PATH };

export type EthSeller = { kind: "pretend" } | { kind: "moonpay"; keys: MoonPayKeys };

/** Who sells ETH on this instance's own page. Null where it has none, which is nearly everywhere. */
export function ethSeller(): EthSeller | null {
  if (env("MOCK_ONLY") === "1" || env("MOCK_ONLY") === "true") return { kind: "pretend" };
  const publishable = env("MOONPAY_PUBLISHABLE_KEY");
  const secret = env("MOONPAY_SECRET_KEY");
  return publishable && secret ? { kind: "moonpay", keys: { publishable, secret } } : null;
}

/** The page this instance's owner is sent to: its own where it has one, or the one it is told of. */
function cardPage(): string | null {
  if (ethSeller()) return BUY_ETH_PATH;
  const url = env("ETH_CARD_URL");
  return url && URL.canParse(url) && new URL(url).protocol === "https:" ? url : null;
}

/** Whether an owner can buy ETH by card. */
export const canBuyEth = (): boolean => cardPage() !== null;

/** Where to buy ETH for a wallet by card. No address is given on sample data, which has no wallet. */
export function buyEthUrl(usd: number | null, address: string | null): string | null {
  const page = cardPage();
  if (!page || usd === null) return null;
  const asked = new URLSearchParams({ usd: String(Math.max(LEAST_CARD_USD, Math.ceil(usd))), ...(address ? { address } : {}) });
  return `${page}?${asked}`;
}

export interface EthPurchase {
  usd: number;
  /** Null for the sample wallet, on sample data only. */
  address: string | null;
}

/** What a link or its form asks to buy. Null when it isn't something that can be bought here. */
export function purchaseOf(asked: { get: (name: string) => unknown }, seller: EthSeller): EthPurchase | null {
  const usd = asked.get("usd");
  const address = asked.get("address") || null;
  if (typeof usd !== "string" || !/^\d{1,6}$/.test(usd) || Number(usd) < LEAST_CARD_USD || Number(usd) > 100_000) return null;
  if (address === null ? seller.kind !== "pretend" : typeof address !== "string" || !/^0x[0-9a-f]{40}$/i.test(address)) return null;
  return { usd: Number(usd), address: address as string | null };
}
