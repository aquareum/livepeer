import type { Customer, KnownActor } from "@livepeer/api-client";

/** An account whose costs can be read, and when it was last used. */
export interface CostAccount {
  id: string;
  seen: string | null;
}

/**
 * The accounts behind one view of Costs, the latest used first, since only so many are read. Where people sign
 * up as customers, every account is a customer's. Anywhere else the engine's accounts are the team's, and only a
 * backend makes customers.
 */
export function costAccounts(by: "customer" | "team", actors: ReadonlyArray<Pick<KnownActor, "actor_id" | "last_seen_at">>, customers: ReadonlyArray<Pick<Customer, "id" | "last_used_at">>, teamOnly: boolean): CostAccount[] {
  const made = customers.map(({ id, last_used_at: seen }) => ({ id, seen }));
  const ids = new Set(made.map(({ id }) => id));
  const others = actors.filter((actor) => !ids.has(actor.actor_id)).map((actor) => ({ id: actor.actor_id, seen: actor.last_seen_at }));
  const accounts = by === "team" ? others : teamOnly ? made : [...made, ...others];
  return accounts.sort((a, b) => (b.seen ?? "").localeCompare(a.seen ?? ""));
}
