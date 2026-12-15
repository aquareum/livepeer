import type { SpendState } from "@livepeer/api-client";
import { Badge } from "@livepeer/ui";

const WORDS: Record<SpendState, { name: string; tone: "neutral" | "live" | "warn"; about: string }> = {
  active: { name: "Active", tone: "live", about: "There is enough to keep running." },
  at_risk: { name: "At risk", tone: "warn", about: "Little is left. Add funding before it runs out, or jobs will stop." },
  blocked: { name: "Blocked", tone: "warn", about: "Nothing is left, so no job can run until funding is added." },
};

export const spendStateAbout = (state: SpendState): string => WORDS[state].about;

export function SpendStateBadge({ state }: { state: SpendState }) {
  return <Badge tone={WORDS[state].tone} className="whitespace-nowrap">{WORDS[state].name}</Badge>;
}
