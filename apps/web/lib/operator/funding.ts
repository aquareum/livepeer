import "server-only";

import { spendStanding, type SpendStanding } from "@livepeer/api-client";

import { instance } from "../instance";
import { buildReaderClient } from "./client";

/** Every page of the admin shows what is left, and working it out is a read of the engine for each of 14 days. */
const KEPT_MS = 60_000;

let kept: { at: number; standing: Promise<SpendStanding> } | null = null;

async function read(): Promise<SpendStanding> {
  const client = await buildReaderClient();
  const [grants, spent, config] = await Promise.all([client.provider.budgets.listGrants(), client.getOverview().catch(() => null), instance()]);
  return spendStanding(grants, { perDay: spent?.data.series.map((day) => day.wholesale_usd), lowUsd: config.payments?.lowBalanceUsd });
}

/** What is left to pay the network with, up to a minute old. Callers must have checked the operator role first. */
export function keptStanding(now = Date.now()): Promise<SpendStanding> {
  if (kept && now - kept.at < KEPT_MS) return kept.standing;
  const standing = read();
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
