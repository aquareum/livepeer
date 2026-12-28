import type { Grant } from "../provider/types";
import type { PayingWallet } from "./types";

/** Whether the instance can go on paying the network: `at_risk` is little left, and `blocked` is nothing. */
export type SpendState = "active" | "at_risk" | "blocked";

/** Why little is left: at the recent pace, for a few days like the busiest one, or under the amount its config names. */
export type SpendRisk = "pace" | "busy_days" | "mark";

export interface SpendStanding {
  /** What can still be spent, in dollars: what has been funded and not spent, or what the wallet has for jobs when that is less. */
  left_usd: number;
  /** What has been put in altogether, in dollars. */
  funded_usd: number;
  state: SpendState;
  /** Set while the state is `at_risk`. */
  risk: SpendRisk | null;
  /** How long what is left lasts at the recent average. Null when nothing was spent lately, or it isn't known. */
  days_left: number | null;
}

export interface SpendPace {
  /** What the network was paid on each recent day, the quiet ones included. */
  perDay?: ReadonlyArray<number> | undefined;
  /** An amount under which the instance is at risk whatever its pace. */
  lowUsd?: number | undefined;
  /** What the wallet that pays has for jobs, in dollars, where it is known. The grant is a limit, and never holds the money. */
  walletUsd?: number | undefined;
}

/** Under this many days left at the recent average, there is little left. */
export const LOW_DAYS = 7;
/** Spending comes in bursts an average hides, so there must also be enough for this many days like the busiest. */
export const LOW_BUSY_DAYS = 3;

/** Worked out from the grants and what was spent lately, until a provider reports a spend state of its own (Q47). */
export function spendStanding(grants: ReadonlyArray<Pick<Grant, "funded" | "spent">>, { perDay = [], lowUsd, walletUsd = Infinity }: SpendPace = {}): SpendStanding {
  const cents = (amount: number) => Math.max(0, Math.round(amount * 100) / 100);
  const funded = grants.reduce((total, grant) => total + Number(grant.funded.amount), 0);
  const left_usd = cents(Math.min(walletUsd, grants.reduce((total, grant) => total - Number(grant.spent.amount), funded)));
  const standing = { left_usd, funded_usd: cents(funded) };
  if (left_usd <= 0) return { ...standing, state: "blocked", risk: null, days_left: null };

  const spent = perDay.reduce((total, day) => total + day, 0);
  const days_left = spent > 0 ? left_usd / (spent / perDay.length) : null;
  const risk: SpendRisk | null =
    days_left !== null && days_left < LOW_DAYS ? "pace"
    : left_usd < Math.max(0, ...perDay) * LOW_BUSY_DAYS ? "busy_days"
    : lowUsd !== undefined && left_usd < lowUsd ? "mark"
    : null;
  return { ...standing, state: risk ? "at_risk" : "active", risk, days_left };
}

/**
 * What is left in ETH, to four places. It is what the wallet has for jobs, or the part of that jobs may still spend when their
 * limit is lower, so it always says the same as the dollars beside it.
 */
export function leftInEth(leftUsd: number, wallet: Pick<PayingWallet, "usd" | "eth">): string {
  return leftUsd >= wallet.usd ? wallet.eth : ((Number(wallet.eth) * leftUsd) / wallet.usd).toFixed(4);
}

/** Where an instance that sells credits stands with its customers. The credit they hold is work they have paid for already. */
export interface CreditCover {
  /** What customers could still spend, at the network's price. */
  held_usd: number;
  /** What could still be sold: what is left past what they hold. */
  free_usd: number;
  /** How much of what they hold there is nothing to pay the network with. Their jobs stop before their credit does. */
  short_usd: number;
}

/** `leftUsd` is what is left to pay the network, the lower of the limit and the wallet (`spendStanding`). */
export function creditCover(grants: ReadonlyArray<Pick<Grant, "allocated" | "spent">>, leftUsd: number): CreditCover {
  const held = Math.max(0, grants.reduce((total, grant) => total + Number(grant.allocated.amount) - Number(grant.spent.amount), 0));
  const cents = (amount: number) => Math.floor(Math.max(0, amount) * 100 + 1e-6) / 100;
  return { held_usd: cents(held), free_usd: cents(leftUsd - held), short_usd: cents(held - leftUsd) };
}
