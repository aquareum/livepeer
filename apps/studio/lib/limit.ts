import type { InstanceDescription } from "@livepeer/api-client/types";

/** The most an agent may spend as someone typed it: in dollars, or in credits where the page showed those. Nothing typed is no limit (null). Undefined when it isn't an amount. */
export function limitFrom(typed: string, inCredits: boolean, { credits_per_usd = 100 }: Pick<InstanceDescription, "credits_per_usd">): number | null | undefined {
  const value = typed.trim();
  if (value === "") return null;
  // A page from before this sends no unit, and its amount could be either.
  if (typeof inCredits !== "boolean") return undefined;
  if (!(inCredits ? /^\d{1,10}$/ : /^\d{1,9}(\.\d{1,2})?$/).test(value)) return undefined;
  const credits = inCredits ? Number(value) : Math.round(Number(value) * credits_per_usd);
  return credits >= 1 ? credits : undefined;
}
