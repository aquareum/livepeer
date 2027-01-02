import type { MoneyShown } from "@livepeer/user-app";

import { MAX_AGENT_LIMIT } from "../public-api/operations";

/** What a new agent may spend in a month unless its person says otherwise: a few short videos. */
const USUAL_LIMIT_USD = 5;

type Unit = Pick<MoneyShown, "inCredits" | "creditsPerUsd">;

/** The limit the approval page starts with, in what the instance shows: dollars, or credits. */
export const usualLimit = ({ inCredits, creditsPerUsd }: Unit): number => (inCredits ? Math.round(USUAL_LIMIT_USD * creditsPerUsd) : USUAL_LIMIT_USD);

/** A limit as someone typed it, in credits. Nothing typed is no limit (null). Undefined when it isn't an amount. */
export function limitFrom(typed: string, { inCredits, creditsPerUsd }: Unit): number | null | undefined {
  const value = typed.trim();
  if (value === "") return null;
  // A page from before limits said what they were typed in, whose amount could be either.
  if (typeof inCredits !== "boolean") return undefined;
  if (!(inCredits ? /^\d{1,10}$/ : /^\d{1,9}(\.\d{1,2})?$/).test(value)) return undefined;
  const credits = inCredits ? Number(value) : Math.round(Number(value) * creditsPerUsd);
  return credits >= 1 && credits <= MAX_AGENT_LIMIT ? credits : undefined;
}
