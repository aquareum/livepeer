import { LOW_BUSY_DAYS, type SpendStanding, type SpendState } from "@livepeer/api-client";
import { Badge } from "@livepeer/ui";

import { lasting, usd } from "./format";
import { Meter } from "./parts";

/** Only a balance that needs something done about it has a name. Enough left is nothing to announce. */
const NEEDS: Record<Exclude<SpendState, "active">, { name: string; about: string }> = {
  at_risk: { name: "Running low", about: "Add funding before it runs out, or jobs will stop." },
  blocked: { name: "Jobs stopped", about: "Nothing is left to pay the network with. Add funding and jobs can run again." },
};

/** What to do about the balance, or null while there is enough. Before anything is put in nothing has stopped, and adding the first fund is asked for where it is done. */
export const spendNeeds = (standing: SpendStanding): string | null => (standing.state === "active" || standing.funded_usd === 0 ? null : NEEDS[standing.state].about);

export const spendName = (state: Exclude<SpendState, "active">): string => NEEDS[state].name;

/** How long what is left will last. Where that isn't why it is low, what is: weeks at the average would contradict the warning. */
export function spendLasts({ risk, days_left }: SpendStanding): string | null {
  if (risk === "busy_days") return `under ${LOW_BUSY_DAYS} busy days`;
  if (risk === "mark") return "under the amount you set";
  return days_left === null ? null : `${lasting(days_left)} left`;
}

/** Under what is left: how much was put in, or a badge in its place once the balance needs attention, and how long it lasts. */
export function SpendHint({ standing }: { standing: SpendStanding }) {
  if (standing.funded_usd === 0) return "nothing funded yet";
  const lasts = spendLasts(standing);
  if (standing.state === "active") return <span>of {usd(standing.funded_usd)} funded{lasts ? <>, <span className="whitespace-nowrap">{lasts}</span></> : null}</span>;
  return <><SpendBadge state={standing.state} />{lasts ? <span> {lasts}</span> : null}</>;
}

/** What is left of what was put in, coloured by whether it needs attention. */
export function SpendMeter({ standing }: { standing: SpendStanding }) {
  if (standing.funded_usd === 0) return null;
  return <Meter left={standing.left_usd} of={standing.funded_usd} tone={standing.state === "active" ? "good" : standing.state === "at_risk" ? "caution" : "bad"} />;
}

export function SpendBadge({ state }: { state: Exclude<SpendState, "active"> }) {
  return <Badge tone={state === "at_risk" ? "caution" : "warn"} className="whitespace-nowrap">{NEEDS[state].name}</Badge>;
}
