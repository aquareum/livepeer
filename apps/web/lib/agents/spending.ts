import "server-only";

import { randomUUID } from "node:crypto";

import { EngineError, NotAvailable, NotOffered, amountWords, hasLimit, type Generation, type Quote, type Spending } from "@livepeer/api-client";

import { keySpending } from "../api-keys";
import { ownerPays } from "../public-api/dollars";
import { ApiError, OPERATIONS, type CallingAgent, type Context, type Operation } from "../public-api/operations";
import { agentConnections } from "./index";

/** Something that spends on someone's behalf: an agent they signed in to, or a key of theirs. */
export interface Spender extends CallingAgent {
  /** How its answers and refusals are named: `agent_limit`, or `key_limit`. */
  kind: "agent" | "key";
  /** Where its person changes its limits. */
  page: string;
  spending: Spending;
}

/** What is held to limits in a request. Null for a person themself, an owner's app and a shared key. */
export function spenderOf({ agent, key }: Pick<Context, "agent" | "key">): Spender | null {
  if (agent) return { ...agent, kind: "agent", page: "Connect page", spending: agentConnections().spending };
  return key ? { ...key, kind: "key", page: "API page", spending: keySpending() } : null;
}

/** What it is told of its own limits, beside a quote and the balance. Only the ones it has. */
interface Standing {
  limit_credits?: number;
  left_credits?: number;
  daily_limit_credits?: number;
  left_today_credits?: number;
}

const fits = (credits: number, { left_credits: month = Infinity, left_today_credits: day = Infinity }: Standing): boolean => credits <= Math.min(month, day);

/** Runs an operation for the caller. `runOperation` gives its own, so that it stays the one place a request reaches one. */
type Run = (operation: Operation, input: Record<string, unknown>) => Promise<unknown>;

const QUOTE = OPERATIONS.find(({ name }) => name === "quote_generation")!;

/** Whether a refusal says for certain that nothing started. Anything else keeps its place in the count. */
const neverStarted = (cause: unknown): boolean => cause instanceof ApiError || cause instanceof NotAvailable || cause instanceof NotOffered || (cause instanceof EngineError && cause.status < 500);

/**
 * Runs an operation for an agent or a key, within the most its person lets it spend in a month and in a day. What it makes is
 * counted at the quoted price before it starts, and at what it took once that is known. Something whose price is only
 * known afterwards is refused while there is a limit, because by then it would be too late to keep to it.
 */
export async function runWithinLimits(spender: Spender, operation: Operation, context: Context, input: Record<string, unknown>, run: Run): Promise<unknown> {
  const { spending } = spender;
  if (hasLimit(spender) && operation.unpriced) {
    throw new ApiError(403, `This ${spender.kind} has a spending limit, and what this costs is only known afterwards, so nothing was started. create_generation has a price first. The person can change the limit on the ${spender.page}.`, `${spender.kind}_limit_unpriced`);
  }
  const standing = async (): Promise<Standing | null> => {
    if (!hasLimit(spender)) return null;
    const { limitCredits: monthly, dailyLimitCredits: daily } = spender;
    const [month, today] = await Promise.all([monthly === null ? 0 : spending.thisMonth(spender.id), daily === null ? 0 : spending.today(spender.id)]);
    return {
      ...(monthly === null ? {} : { limit_credits: monthly, left_credits: Math.max(0, monthly - month) }),
      ...(daily === null ? {} : { daily_limit_credits: daily, left_today_credits: Math.max(0, daily - today) }),
    };
  };

  switch (operation.name) {
    case "get_balance": {
      const [balance, limits] = await Promise.all([run(operation, input), standing()]);
      return limits ? { ...(balance as object), [`${spender.kind}_limit`]: limits } : balance;
    }
    case "quote_generation": {
      const [quote, limits] = await Promise.all([run(operation, input) as Promise<Quote>, standing()]);
      return limits ? { ...quote, affordable: quote.affordable && fits(quote.credits, limits), [`${spender.kind}_limit`]: limits } : quote;
    }
    case "get_generation":
    case "cancel_generation": {
      const generation = (await run(operation, input)) as Generation;
      if (generation.credits_final) await spending.settle(spender.id, generation.id, generation.credits_charged);
      return generation;
    }
    case "create_generation":
      return create(spender, operation, context, input, run);
    default:
      return run(operation, input);
  }
}

async function create(spender: Spender, operation: Operation, context: Context, input: Record<string, unknown>, run: Run): Promise<Generation> {
  const { spending } = spender;
  // A reference that isn't text is refused by the operation, before anything starts.
  const ref = typeof input.operation_ref === "string" ? input.operation_ref : randomUUID();
  const named = { ...input, operation_ref: input.operation_ref ?? ref };
  let price = 0;
  let added = false;
  // Asking again about something already started is answered even when the limit has nothing left.
  if (hasLimit(spender) && !(await spending.counted(spender.id, ref))) {
    price = ((await run(QUOTE, input)) as Quote).credits;
    const reserved = await spending.reserve(spender.id, ref, price);
    if (!reserved.room) {
      const words = (credits: number) => amountWords(credits, { creditsPerUsd: context.instance.credits_per_usd ?? 100, inDollars: ownerPays(context.instance) });
      throw new ApiError(402, `This costs ${words(price)}, and this ${spender.kind} has ${words(reserved.left)} left of the ${words(reserved.limit)} it may spend ${reserved.period === "day" ? "today" : "this month"}. Nothing was started. The person can change the limit on the ${spender.page}.`, `${spender.kind}_limit_reached`);
    }
    added = reserved.added;
  }
  let generation: Generation;
  try {
    generation = (await run(operation, named)) as Generation;
  } catch (cause) {
    if (added && neverStarted(cause)) await spending.release(spender.id, ref);
    throw cause;
  }
  await spending.count(spender.id, ref, generation.id, generation.credits_final ? generation.credits_charged : Math.max(price, generation.credits_charged));
  return generation;
}
