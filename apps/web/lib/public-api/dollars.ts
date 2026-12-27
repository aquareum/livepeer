import type { InstanceDescription } from "@livepeer/api-client";

/** Whether this instance sells nothing: its owner pays, so amounts are dollars and there are no plans or credits. */
export const ownerPays = (instance: InstanceDescription): boolean => instance.payments_mode === "owner";

/** The amounts held in credits, by field, and the dollars each is said as. */
const DOLLARS: Record<string, string> = { credits: "usd", credits_charged: "charged_usd", limit_credits: "limit_usd", spent_credits: "spent_usd", left_credits: "left_usd", daily_limit_credits: "daily_limit_usd", spent_today_credits: "spent_today_usd", left_today_credits: "left_today_usd" };
/** What a caller sent and what a capability answered: theirs, whatever a field in it is called. */
const NOT_OURS = new Set(["request", "response"]);

/** An amount in dollars as the API writes one: "0.55", with more places only where a credit is less than a cent. */
export function usdOf(credits: number, creditsPerUsd: number): string {
  const [whole, places = ""] = (credits / creditsPerUsd).toFixed(6).split(".");
  return `${whole}.${places.slice(0, 2)}${places.slice(2).replace(/0+$/, "")}`;
}

/**
 * An operation's answer where the owner pays, with each amount in dollars. Over REST the dollars are added
 * and the credits stay, because the phone apps read them. An agent reads its answer to a person, so for one
 * (`only`) the dollars take the credits' place.
 */
export function inDollars(value: unknown, creditsPerUsd: number, { only }: { only: boolean }): unknown {
  if (Array.isArray(value)) return value.map((entry) => inDollars(entry, creditsPerUsd, { only }));
  if (typeof value !== "object" || value === null) return value;
  const fields = Object.entries(value).flatMap(([name, held]): Array<[string, unknown]> => {
    const said = Object.hasOwn(DOLLARS, name) ? DOLLARS[name] : undefined;
    if (said && (typeof held === "number" || held === null)) {
      const dollars: [string, unknown] = [said, held === null ? null : usdOf(held, creditsPerUsd)];
      return only ? [dollars] : [[name, held], dollars];
    }
    if (only && name === "credits_final") return [["charge_final", held]];
    if (only && name === "code" && held === "insufficient_credits") return [[name, "insufficient_budget"]];
    return [[name, NOT_OURS.has(name) ? held : inDollars(held, creditsPerUsd, { only })]];
  });
  return Object.fromEntries(fields);
}
