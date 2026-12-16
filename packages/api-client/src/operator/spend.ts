import type { Grant } from "../provider/types";

/** Whether the instance can go on paying the network: `at_risk` is little left, and `blocked` is nothing. */
export type SpendState = "active" | "at_risk" | "blocked";

export interface SpendStanding {
  /** What has been funded and not spent, in dollars. */
  left_usd: number;
  /** What has been put in altogether, in dollars. */
  funded_usd: number;
  state: SpendState;
}

/** What is left to spend, under which an instance is said to be at risk unless its config says otherwise. */
export const LOW_BALANCE_USD = 25;

/** Worked out from the grants until a provider reports a spend state of its own (Q47). */
export function spendStanding(grants: ReadonlyArray<Pick<Grant, "funded" | "spent">>, lowUsd = LOW_BALANCE_USD): SpendStanding {
  const cents = (amount: number) => Math.max(0, Math.round(amount * 100) / 100);
  const funded = grants.reduce((total, grant) => total + Number(grant.funded.amount), 0);
  const left_usd = cents(grants.reduce((total, grant) => total - Number(grant.spent.amount), funded));
  return { left_usd, funded_usd: cents(funded), state: left_usd <= 0 ? "blocked" : left_usd < lowUsd ? "at_risk" : "active" };
}
