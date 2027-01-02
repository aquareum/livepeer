import { isSharedAccount } from "../shared-account";
import { EngineError, readJobCost, type EngineConfig } from "../live/engine";
import type { MediaStore } from "../media";
import { OutcomeUnknown, type PaymentProvider } from "../provider/types";
import { createFollower, ended } from "./follow";
import { opensSession } from "./session";
import { payerOf, type GenerationRecord, type GenerationStore } from "./store";

/** One someone has asked about this recently is being watched, and left to them. */
const WATCHED_MS = 30_000;
/** How many are followed, and how many looked at for giving back, in one round. */
const BATCH = 40;
/** How many are asked about at once. */
const AT_ONCE = 4;
/** Past the engine's 7 days for a result, with a day over: one nobody could ask about until now is given up. */
const GIVE_UP_MS = 8 * 24 * 60 * 60_000;
/** A failed one is forgotten after this, with the words it was asked for in (docs/generation.md, section 16). */
const FORGET_MS = 30 * 24 * 60 * 60_000;
/** When a cost that isn't final yet is looked at again, and one that couldn't be given back. */
const COST_AGAIN_MS = 2 * 60_000;
const GIVE_AGAIN_MS = 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/**
 * How many fees one person is given back in a day (G7). Past it the operator decides. A fee given back comes out of
 * the instance's funding, on top of the budget the account was given, so without a limit someone who can make jobs
 * fail could spend all of it.
 */
export const GIVE_BACKS_A_DAY = 10;

export interface GenerationRoundOptions {
  store: GenerationStore;
  media: Pick<MediaStore, "keepMade">;
  engineUrl: string;
  /** The key kept for a person, or null when there is none. Used for jobs that person started and nothing else (G10). */
  keyOf: (userId: string) => Promise<string | null>;
  /** Reads what a job cost. Without it nothing is given back. */
  reader?: string | undefined;
  /** Gives a fee back to the person's allocation. Without it nothing is. */
  topUp?: PaymentProvider["budgets"]["topUpAllocation"] | undefined;
  /** The same limit for a shared key, which serves an app's many users. Without it a shared key has a person's. */
  sharedGiveBacksADay?: number;
  /** What went wrong, for the server's log. Never holds a key or anyone's words. */
  report?: (message: string) => void;
  /** How long a round may go on starting work. */
  budgetMs?: number;
  now?: () => number;
}

export interface GenerationRound {
  followed: number;
  givenBack: number;
  forgotten: number;
}

/** A fee as a top-up takes it: digits with at most 18 places. Null when it isn't one, or is nothing. */
export function feeAmount(usd: string | null | undefined): string | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(usd ?? "");
  if (!match) return null;
  const places = (match[2] ?? "").slice(0, 18).replace(/0+$/, "");
  const amount = places ? `${match[1]}.${places}` : (match[1] ?? "0");
  return /[1-9]/.test(amount) ? amount : null;
}

/** One after another in a few lanes, starting nothing once time is up. One that fails doesn't stop the rest. */
export async function each(records: GenerationRecord[], until: () => boolean, work: (record: GenerationRecord) => Promise<void>, report: (message: string) => void, atOnce = AT_ONCE): Promise<void> {
  const waiting = [...records];
  const lane = async (): Promise<void> => {
    for (let record = waiting.shift(); record && !until(); record = waiting.shift()) {
      const { id } = record;
      await work(record).catch((cause: unknown) => report(`${id}: ${cause instanceof Error ? cause.name : "unknown error"}`));
    }
  };
  await Promise.all(Array.from({ length: atOnce }, lane));
}

/**
 * What happens to generations while nobody is watching: each open one is followed, and what it made copied
 * into its owner's library, with that person's own key; what a failed one cost is given back once; and
 * failures are forgotten in time. Safe to run twice at once, on one server or several.
 */
export async function runGenerationRound(options: GenerationRoundOptions): Promise<GenerationRound> {
  const { store, reader, topUp } = options;
  const now = options.now ?? Date.now;
  const report = options.report ?? (() => undefined);
  const stopAt = now() + (options.budgetMs ?? 30_000);
  const late = (): boolean => now() >= stopAt;
  const done: GenerationRound = { followed: 0, givenBack: 0, forgotten: 0 };
  const soon = (ms: number): string => new Date(now() + ms).toISOString();

  const follow = async (record: GenerationRecord): Promise<void> => {
    const token = await options.keyOf(payerOf(record));
    const { follow: ask, fail } = createFollower({ engine: { url: options.engineUrl, ...(token ? { token } : {}) }, store, media: options.media, now });
    // Asked about even without a key to ask with, so it takes its turn and doesn't hold up the others.
    const latest = token ? await ask(record) : ((await store.change(record.id, { checked_at: soon(0) })) ?? record);
    done.followed += 1;
    if (!ended(latest) && now() - Date.parse(latest.created_at) > GIVE_UP_MS) await fail(latest, "outcome_unknown", true);
  };

  const giveBack = async (record: GenerationRecord): Promise<void> => {
    if (!topUp || !reader) return;
    const stop = (): Promise<void> => store.settle(record.id, { settle_at: null });
    if (!record.job_id || (record.ended_at !== null && now() - Date.parse(record.ended_at) > FORGET_MS)) return stop();
    const engine: EngineConfig = { url: options.engineUrl, token: reader };
    let cost;
    try {
      cost = await readJobCost(engine, record.job_id);
    } catch (cause) {
      return store.settle(record.id, { settle_at: cause instanceof EngineError && cause.status === 404 ? null : soon(GIVE_AGAIN_MS) });
    }
    if (cost.status === "none") return stop();
    if (cost.status === "pending") return store.settle(record.id, { settle_at: soon(COST_AGAIN_MS) });
    // A job that delivered is owed nothing, unless what it delivered never reached the person. The engine calls a
    // session delivered once it was open, whatever its model then made.
    const lost = opensSession(record.submission) || record.failure_code === "result_lost" || record.failure_code === "result_too_large";
    if (!lost && feeAmount(cost.billable?.fee_usd) !== null) return stop();
    const amount = feeAmount(cost.fees.fee_usd);
    if (amount === null) return stop();
    const limit = isSharedAccount(record.user_id) ? (options.sharedGiveBacksADay ?? GIVE_BACKS_A_DAY) : GIVE_BACKS_A_DAY;
    if ((await store.givenBackSince(record.user_id, new Date(now() - DAY_MS))) >= limit) {
      report(`${record.id}: not given back, the day's limit is reached`);
      return stop();
    }
    try {
      // Named by the generation, so however often it is sent the engine adds it once.
      await topUp(payerOf(record), { amount, currency: "USD" }, `giveback-${record.id}`);
    } catch (cause) {
      // Already given back under this name, before the engine corrected the fee.
      const already = cause instanceof EngineError && cause.code === "operation_conflict";
      if (!already) {
        report(`${record.id}: not given back yet (${cause instanceof EngineError ? cause.status : cause instanceof OutcomeUnknown ? "unknown outcome" : "no answer"})`);
        return store.settle(record.id, { settle_at: soon(GIVE_AGAIN_MS) });
      }
    }
    await store.settle(record.id, { settle_at: null, given_back_at: soon(0) });
    done.givenBack += 1;
  };

  await each(await store.unattended(new Date(now() - WATCHED_MS), BATCH), late, follow, report);
  // One at a time, so the day's limit is counted as it is reached.
  for (const record of late() ? [] : await store.toSettle(new Date(now()), BATCH)) {
    if (late()) break;
    await giveBack(record).catch((cause: unknown) => report(`${record.id}: ${cause instanceof Error ? cause.name : "unknown error"}`));
  }
  done.forgotten = await store.forgetFailed(new Date(now() - FORGET_MS));
  return done;
}
