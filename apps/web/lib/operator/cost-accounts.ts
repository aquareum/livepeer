import { isSharedAccount, type Customer, type KnownActor } from "@livepeer/api-client";

/** An account whose costs can be read, and when it was last used. */
export interface CostAccount {
  id: string;
  seen: string | null;
}

/**
 * The accounts behind one view of Costs, the latest used first, since only so many are read. The instance's
 * shared keys are with its team. Where customers sign in, `team` is who runs the instance and every other account
 * is a customer's. Anywhere else (`team` is null) only a backend makes customers, and everyone else is the team.
 */
export function costAccounts(by: "customer" | "team", actors: ReadonlyArray<Pick<KnownActor, "actor_id" | "last_seen_at">>, customers: ReadonlyArray<Pick<Customer, "id" | "last_used_at">>, team: ReadonlyArray<string> | null): CostAccount[] {
  const made = customers.map(({ id, last_used_at: seen }) => ({ id, seen }));
  const ids = new Set(made.map(({ id }) => id));
  const others = actors.filter((actor) => !ids.has(actor.actor_id)).map((actor) => ({ id: actor.actor_id, seen: actor.last_seen_at }));
  const onTeam = ({ id }: CostAccount) => isSharedAccount(id) || team === null || team.includes(id);
  const accounts = by === "team" ? others.filter(onTeam) : [...made, ...others.filter((account) => !onTeam(account))];
  return accounts.sort((a, b) => (b.seen ?? "").localeCompare(a.seen ?? ""));
}
