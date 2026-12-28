/**
 * Where each payment has got to. Reworked from PymtHouse's `receipts.ts`, with its author's permission.
 *
 * What makes a payment count once is the reference the clearinghouse is given, not the lease here: the lease only keeps
 * two workers from asking about one payment at the same moment.
 */
import { and, asc, eq, inArray, isNull, lt, lte, ne, or } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "./schema";

const { cardPayments } = schema;

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;
export type PaymentRow = typeof cardPayments.$inferSelect;
export type PaymentKey = Pick<PaymentRow, "livemode" | "paymentIntentId">;
/** What Stripe says was paid, and for whom. None of it ever changes. */
export type PaidPayment = Pick<PaymentRow, "livemode" | "paymentIntentId" | "checkoutId" | "tenantId" | "accountId" | "amountUsdMicros" | "addsUsdMicros">;
export type PaymentPatch = Partial<Pick<PaymentRow, "state" | "attempts" | "lastError" | "nextAttemptAt" | "leaseExpiresAt" | "addedAt">>;

const OPEN = ["received", "retry_due"] as const;

const byKey = (key: PaymentKey) => and(eq(cardPayments.livemode, key.livemode), eq(cardPayments.paymentIntentId, key.paymentIntentId));
const free = (now: Date) => or(isNull(cardPayments.leaseExpiresAt), lt(cardPayments.leaseExpiresAt, now));

export function createStore(db: Database) {
  const get = async (key: PaymentKey): Promise<PaymentRow | null> => (await db.select().from(cardPayments).where(byKey(key)))[0] ?? null;
  return {
    get,
    /** Writes a payment down unless it already is, and answers with what is kept. */
    async open(payment: PaidPayment, now: Date, nextAttemptAt: Date): Promise<PaymentRow> {
      await db.insert(cardPayments).values({ ...payment, state: "received", nextAttemptAt, createdAt: now, updatedAt: now }).onConflictDoNothing();
      const kept = await get(payment);
      if (!kept) throw new Error("A payment that was just written down could not be read back");
      return kept;
    },
    /** Takes one payment that is still open. Null when it is finished, or another worker has it. */
    async take(key: PaymentKey, now: Date, until: Date): Promise<PaymentRow | null> {
      const [row] = await db.update(cardPayments).set({ leaseExpiresAt: until, updatedAt: now }).where(and(byKey(key), inArray(cardPayments.state, [...OPEN]), free(now))).returning();
      return row ?? null;
    },
    /** Which payments are due another try, the longest waiting first. */
    async due(now: Date, limit: number): Promise<PaymentKey[]> {
      return db.select({ livemode: cardPayments.livemode, paymentIntentId: cardPayments.paymentIntentId }).from(cardPayments).where(and(inArray(cardPayments.state, [...OPEN]), lte(cardPayments.nextAttemptAt, now), free(now))).orderBy(asc(cardPayments.nextAttemptAt)).limit(limit);
    },
    /** Changes a payment while it is still as `from` was read. Null when another worker has changed it since. */
    async move(from: PaymentRow, patch: PaymentPatch, now: Date): Promise<PaymentRow | null> {
      const lease = from.leaseExpiresAt ? eq(cardPayments.leaseExpiresAt, from.leaseExpiresAt) : isNull(cardPayments.leaseExpiresAt);
      const [row] = await db.update(cardPayments).set({ ...patch, updatedAt: now }).where(and(byKey(from), eq(cardPayments.state, from.state), lease)).returning();
      return row ?? null;
    },
    /** Every payment taken and not added yet, the oldest first. */
    async notAdded(): Promise<PaymentRow[]> {
      return db.select().from(cardPayments).where(ne(cardPayments.state, "added")).orderBy(asc(cardPayments.createdAt));
    },
  };
}

export type Store = ReturnType<typeof createStore>;
