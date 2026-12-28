/**
 * Adds a paid payment to its payer's funds, or to a customer's credit, once. Reworked from PymtHouse's `prepaid-credit.ts`, with its author's
 * permission.
 *
 *   received → added          the clearinghouse took it
 *            → retry_due      no answer, or "not now": tried again by itself, waiting longer each time
 *            → needs_person   the clearinghouse refused it. The money is taken, so a person decides (`main.ts retry`)
 *                             → refunded   they gave all of it back in Stripe instead
 *
 * However often a payment is reported or tried, the clearinghouse is given the same reference for it, and adds it once.
 */
import { ADD_TIMEOUT_MS, type Engine } from "./engine";
import type { PaidPayment, PaymentKey, PaymentRow, Store } from "./store";

/** Longer than the engine is waited for, so that nobody else takes a payment that is still being added. */
export const LEASE_MS = ADD_TIMEOUT_MS + 25_000;
export const FIRST_WAIT_MS = 30_000;
const LONGEST_WAIT_MS = 60 * 60_000;
export const BATCH = 20;

export class PaymentChanged extends Error {}

export interface Log {
  (level: "info" | "error", message: string, about?: Record<string, string | number>): void;
}

export interface CreditDeps {
  store: Store;
  engine: Pick<Engine, "addFunds" | "addCredit">;
  now?: () => Date;
  log: Log;
}

/** The clearinghouse keeps every reference for good, so how this is written can never change. */
export const operationRef = ({ livemode, paymentIntentId, accountId }: PaymentKey & Pick<PaidPayment, "accountId">): string =>
  `${accountId === null ? "owner-grant" : "customer-credit"}:v1:${livemode ? "live" : "sbx"}:platform:${paymentIntentId}`;

/** 30 seconds, 1 minute, 2 minutes, and so on up to an hour. */
export const waitAfter = (failures: number): number => Math.min(FIRST_WAIT_MS * 2 ** Math.min(failures - 1, 20), LONGEST_WAIT_MS);

const same = (a: PaidPayment, b: PaidPayment) => a.checkoutId === b.checkoutId && a.tenantId === b.tenantId && a.accountId === b.accountId && a.amountUsdMicros === b.amountUsdMicros && a.addsUsdMicros === b.addsUsdMicros;

export function createCredit({ store, engine, log, now = () => new Date() }: CreditDeps) {
  const later = (ms: number) => new Date(now().getTime() + ms);

  /** Tries one payment, if nobody else is and it isn't finished, and answers with how it stands. */
  const advance = async (key: PaymentKey): Promise<PaymentRow | null> => {
    const taken = await store.take(key, now(), later(LEASE_MS));
    if (!taken) return store.get(key);
    const about = { payment: taken.paymentIntentId, tenant: taken.tenantId };
    // Credit that is being taken back is ended and given anew (`reversal.ts`), and what is added in between would be lost.
    if (taken.accountId !== null && (await store.reversing({ ...taken, accountId: taken.accountId }, now()))) {
      return (await store.move(taken, { nextAttemptAt: later(FIRST_WAIT_MS), leaseExpiresAt: null }, now())) ?? store.get(key);
    }
    const result = await (taken.accountId === null ? engine.addFunds(taken.tenantId, taken.addsUsdMicros, operationRef(taken)) : engine.addCredit(taken.tenantId, taken.accountId, taken.addsUsdMicros, operationRef(taken)));
    if (result.kind === "added") {
      log("info", "payment added", about);
      return (await store.move(taken, { state: "added", addedAt: now(), lastError: null, nextAttemptAt: null, leaseExpiresAt: null }, now())) ?? store.get(key);
    }
    const attempts = taken.attempts + 1;
    if (result.kind === "later") {
      log("error", "payment not added yet, and will be tried again", { ...about, attempts, reason: result.detail });
      return (await store.move(taken, { state: "retry_due", attempts, lastError: result.detail, nextAttemptAt: later(waitAfter(attempts)), leaseExpiresAt: null }, now())) ?? store.get(key);
    }
    log("error", "PAYMENT TAKEN BUT REFUSED BY THE CLEARINGHOUSE: a person has to look at it", { ...about, reason: result.detail });
    return (await store.move(taken, { state: "needs_person", attempts, lastError: result.detail, nextAttemptAt: null, leaseExpiresAt: null }, now())) ?? store.get(key);
  };

  return {
    /** Writes a paid payment down before anything else, then adds it. Safe to call any number of times, and at once. */
    async credit(payment: PaidPayment): Promise<PaymentRow> {
      const kept = await store.open(payment, now(), later(FIRST_WAIT_MS));
      if (!same(kept, payment)) throw new PaymentChanged(`Stripe now says something else about ${payment.paymentIntentId} than when it was paid`);
      if (kept.state === "added" || kept.state === "needs_person" || kept.state === "refunded") return kept;
      // A page that keeps asking doesn't hurry it: every try that fails makes the next wait longer.
      if (kept.state === "retry_due" && kept.nextAttemptAt && kept.nextAttemptAt > now()) return kept;
      return (await advance(payment)) ?? kept;
    },
    /** Tries again whatever is due: what the engine didn't answer for, and what a stopped worker left. */
    async retryDue(): Promise<number> {
      const due = await store.due(now(), BATCH);
      for (const key of due) await advance(key);
      return due.length;
    },
    /** A person's word to try a refused payment again, once they have mended the reason. */
    async retry(key: PaymentKey): Promise<PaymentRow | null> {
      const row = await store.get(key);
      if (row?.state !== "needs_person") return row;
      const moved = await store.move(row, { state: "retry_due", nextAttemptAt: now() }, now());
      if (moved) log("info", "payment tried again by hand", { payment: row.paymentIntentId, tenant: row.tenantId });
      return advance(key);
    },
  };
}

export type Credit = ReturnType<typeof createCredit>;
