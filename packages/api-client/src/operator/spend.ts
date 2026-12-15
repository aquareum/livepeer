import type { Grant } from "../provider/types";

/** Whether the instance can go on paying the network: `at_risk` is little left, and `blocked` is nothing. */
export type SpendState = "active" | "at_risk" | "blocked";

export interface SpendStanding {
  /** What has been funded and not spent, in dollars. */
  left_usd: number;
  state: SpendState;
}

/** What is left to spend, under which an instance is said to be at risk unless its config says otherwise. */
export const LOW_BALANCE_USD = 25;

/** Worked out from the grants until a provider reports a spend state of its own (Q47). */
export function spendStanding(grants: ReadonlyArray<Pick<Grant, "funded" | "spent">>, lowUsd = LOW_BALANCE_USD): SpendStanding {
  const left = grants.reduce((total, grant) => total + Number(grant.funded.amount) - Number(grant.spent.amount), 0);
  const left_usd = Math.max(0, Math.round(left * 100) / 100);
  return { left_usd, state: left_usd <= 0 ? "blocked" : left_usd < lowUsd ? "at_risk" : "active" };
}
