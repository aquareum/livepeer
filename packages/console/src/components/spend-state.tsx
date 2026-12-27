import type { SpendStanding, SpendState } from "@livepeer/api-client";
import { Badge } from "@livepeer/ui";

/** Only a balance that needs something done about it has a name. Enough left is nothing to announce. */
const NEEDS: Record<Exclude<SpendState, "active">, { name: string; about: string }> = {
  at_risk: { name: "Running low", about: "Add funding before it runs out, or jobs will stop." },
  blocked: { name: "Jobs stopped", about: "Nothing is left to pay the network with. Add funding and jobs can run again." },
};

/** What to do about the balance, or null while there is enough. Before anything is put in nothing has stopped, and adding the first fund is asked for where it is done. */
export const spendNeeds = (standing: SpendStanding): string | null => (standing.state === "active" || standing.funded_usd === 0 ? null : NEEDS[standing.state].about);

export const spendName = (state: Exclude<SpendState, "active">): string => NEEDS[state].name;

export function SpendBadge({ state }: { state: Exclude<SpendState, "active"> }) {
  return <Badge tone={state === "at_risk" ? "caution" : "warn"} className="whitespace-nowrap">{NEEDS[state].name}</Badge>;
}
