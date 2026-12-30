import "server-only";

import { LEAST_BUY_USD, MOST_BUY_USD, mockEthSeller, type EthSeller } from "@livepeer/api-client";

import { env } from "../env";

/** Who sells ETH to this instance's owner. Only sample data has one, until Coinbase has approved us (docs/buying-eth.md). */
export const ethSeller = (): EthSeller | null => (env("MOCK_ONLY") === "1" || env("MOCK_ONLY") === "true" ? mockEthSeller : null);

/** The whole dollars to buy for an amount. Null where nobody sells ETH, or not that much of it. */
export function toBuy(usd: number | null): number | null {
  if (usd === null || !ethSeller()) return null;
  const whole = Math.max(LEAST_BUY_USD, Math.ceil(usd - 1e-6));
  return whole <= MOST_BUY_USD ? whole : null;
}
