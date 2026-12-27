import "server-only";

import { spendStanding, type OperatorClient, type SpendStanding } from "@livepeer/api-client";

import { instance } from "../instance";
import { backed, ownClearinghouse, payingWallet } from "./clearinghouse";
import { buildReaderClient } from "./client";

/** Every page of the admin shows what is left, and working it out is a read of the engine for each of 14 days. */
const KEPT_MS = 60_000;

let kept: { at: number; standing: Promise<SpendStanding> } | null = null;

/**
 * What is left, read now. `sure` is false when the pace of spending couldn't be read and nothing else says funds
 * are low: they may be, so nobody should be told they are enough.
 */
export async function readStanding(client: Pick<OperatorClient, "provider" | "getOverview">): Promise<{ standing: SpendStanding; sure: boolean }> {
  // First, since it lets jobs spend ETH that has just arrived.
  const wallet = await payingWallet();
  const [grants, spent, config] = await Promise.all([client.provider.budgets.listGrants(), client.getOverview().catch(() => null), instance()]);
  const standing = backed(spendStanding(grants, { perDay: spent?.data.series.map((day) => day.wholesale_usd), lowUsd: config.payments?.lowBalanceUsd, walletUsd: wallet?.usd }), await ownClearinghouse(config));
  return { standing, sure: spent !== null || standing.state !== "active" };
}

/** What is left to pay the network with, up to a minute old. Callers must have checked the operator role first. */
export function keptStanding(now = Date.now()): Promise<SpendStanding> {
  if (kept && now - kept.at < KEPT_MS) return kept.standing;
  const standing = buildReaderClient().then(readStanding).then((answer) => answer.standing);
  const entry = { at: now, standing };
  kept = entry;
  // A failure isn't kept, so the next page asks again.
  standing.catch(() => {
    if (kept === entry) kept = null;
  });
  return standing;
}

/** After money is added, so nobody is shown what was left before it. */
export function forgetStanding(): void {
  kept = null;
}
