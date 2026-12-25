import { AGENT_LIMIT_HINT } from "@livepeer/user-app/connect-skill";
import type { MoneyShown } from "@livepeer/user-app";

import { MAX_AGENT_LIMIT } from "../public-api/operations";

/** What the approval page says under the limit. */
export const limitText = AGENT_LIMIT_HINT;

/** What a new agent may spend in a month unless its person says otherwise: a few short videos. */
const USUAL_LIMIT_USD = 5;

type Unit = Pick<MoneyShown, "ownerPays" | "creditsPerUsd">;

/** The limit the approval page starts with, in what the instance shows: credits, or dollars where its owner pays. */
export const usualLimit = ({ ownerPays, creditsPerUsd }: Unit): number => (ownerPays ? USUAL_LIMIT_USD : Math.round(USUAL_LIMIT_USD * creditsPerUsd));

/** A limit as someone typed it, in credits. Nothing typed is no limit (null). Undefined when it isn't an amount. */
export function limitFrom(typed: string, { ownerPays, creditsPerUsd }: Unit): number | null | undefined {
  const value = typed.trim();
  if (value === "") return null;
  if (!(ownerPays ? /^\d{1,9}(\.\d{1,2})?$/ : /^\d{1,10}$/).test(value)) return undefined;
  const credits = ownerPays ? Math.round(Number(value) * creditsPerUsd) : Number(value);
  return credits >= 1 && credits <= MAX_AGENT_LIMIT ? credits : undefined;
}
