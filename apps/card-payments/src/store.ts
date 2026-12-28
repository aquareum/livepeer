/**
 * Where each payment has got to. Reworked from PymtHouse's `receipts.ts`, with its author's permission.
 *
 * What makes a payment count once is the reference the clearinghouse is given, not the lease here: the lease only keeps
 * two workers from asking about one payment at the same moment.
 */
import { and, asc, count, eq, gte, inArray, isNull, lt, lte, max, ne, not, notInArray, or } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "./schema";

const { cardPayments, cardReversals } = schema;

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;
export type PaymentRow = typeof cardPayments.$inferSelect;
export type PaymentKey = Pick<PaymentRow, "livemode" | "paymentIntentId">;
/** What Stripe says was paid, and for whom. None of it ever changes. */
export type PaidPayment = Pick<PaymentRow, "livemode" | "paymentIntentId" | "checkoutId" | "tenantId" | "accountId" | "amountUsdMicros" | "addsUsdMicros">;
export type PaymentPatch = Partial<Pick<PaymentRow, "state" | "attempts" | "lastError" | "nextAttemptAt" | "leaseExpiresAt" | "addedAt">>;

export type ReversalRow = typeof cardReversals.$inferSelect;
export type ReversalKey = PaymentKey & Pick<ReversalRow, "step">;
export type NewReversal = Pick<ReversalRow, "livemode" | "paymentIntentId" | "step" | "tenantId" | "accountId" | "kind" | "owedUsdMicros">;
export type ReversalPatch = Partial<Pick<ReversalRow, "state" | "movedUsdMicros" | "allocationId" | "leavesUsdMicros" | "label" | "paused" | "attempts" | "lastError" | "nextAttemptAt" | "leaseExpiresAt">>;
export type Account = Pick<ReversalRow, "livemode" | "tenantId" | "accountId">;

const OPEN = ["received", "retry_due"] as const;
const UNDONE = ["due", "planned"] as const;

const byKey = (key: PaymentKey) => and(eq(cardPayments.livemode, key.livemode), eq(cardPayments.paymentIntentId, key.paymentIntentId));
const ofPayment = (key: PaymentKey) => and(eq(cardReversals.livemode, key.livemode), eq(cardReversals.paymentIntentId, key.paymentIntentId));
const byStep = (key: ReversalKey) => and(ofPayment(key), eq(cardReversals.step, key.step));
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
      return db.select().from(cardPayments).where(notInArray(cardPayments.state, ["added", "refunded"])).orderBy(asc(cardPayments.createdAt));
    },
    /** How many payments there are of each standing, and when the last was added. */
    async counts(livemode: boolean): Promise<{ added: number; waiting: number; needs_person: number; last_added_at: string | null }> {
      const rows = await db.select({ state: cardPayments.state, many: count(), last: max(cardPayments.addedAt) }).from(cardPayments).where(eq(cardPayments.livemode, livemode)).groupBy(cardPayments.state);
      const many = (...states: string[]) => rows.filter(({ state }) => states.includes(state)).reduce((sum, row) => sum + row.many, 0);
      return { added: many("added"), waiting: many(...OPEN), needs_person: many("needs_person"), last_added_at: rows.find(({ state }) => state === "added")?.last?.toISOString() ?? null };
    },
    /** Whether a payment for this account may still be on its way to being added. */
    async adding({ livemode, tenantId, accountId }: Account): Promise<boolean> {
      const [row] = await db.select({ id: cardPayments.paymentIntentId }).from(cardPayments).where(and(eq(cardPayments.livemode, livemode), eq(cardPayments.tenantId, tenantId), eq(cardPayments.accountId, accountId), inArray(cardPayments.state, [...OPEN]))).limit(1);
      return Boolean(row);
    },

    /** What has come of a payment's refunds and disputes so far, in order. */
    async reversals(key: PaymentKey): Promise<ReversalRow[]> {
      return db.select().from(cardReversals).where(ofPayment(key)).orderBy(asc(cardReversals.step));
    },
    /** False when somebody else wrote that step first. */
    async addReversal(row: NewReversal, now: Date): Promise<boolean> {
      const written = await db.insert(cardReversals).values({ ...row, state: "due", nextAttemptAt: now, createdAt: now, updatedAt: now }).onConflictDoNothing().returning({ step: cardReversals.step });
      return written.length > 0;
    },
    async takeReversal(key: ReversalKey, now: Date, until: Date): Promise<ReversalRow | null> {
      const [row] = await db.update(cardReversals).set({ leaseExpiresAt: until, updatedAt: now }).where(and(byStep(key), inArray(cardReversals.state, [...UNDONE]), or(isNull(cardReversals.leaseExpiresAt), lt(cardReversals.leaseExpiresAt, now)))).returning();
      return row ?? null;
    },
    async moveReversal(from: ReversalRow, patch: ReversalPatch, now: Date): Promise<ReversalRow | null> {
      const lease = from.leaseExpiresAt ? eq(cardReversals.leaseExpiresAt, from.leaseExpiresAt) : isNull(cardReversals.leaseExpiresAt);
      const [row] = await db.update(cardReversals).set({ ...patch, updatedAt: now }).where(and(byStep(from), eq(cardReversals.state, from.state), lease)).returning();
      return row ?? null;
    },
    async reversalsDue(now: Date, limit: number): Promise<ReversalKey[]> {
      return db.select({ livemode: cardReversals.livemode, paymentIntentId: cardReversals.paymentIntentId, step: cardReversals.step }).from(cardReversals).where(and(inArray(cardReversals.state, [...UNDONE]), lte(cardReversals.nextAttemptAt, now), or(isNull(cardReversals.leaseExpiresAt), lt(cardReversals.leaseExpiresAt, now)))).orderBy(asc(cardReversals.nextAttemptAt), asc(cardReversals.step)).limit(limit);
    },
    /** Whether credit is being taken from this account, or returned to it, by a step other than `except`. */
    async reversing({ livemode, tenantId, accountId }: Account, now: Date, except?: ReversalKey): Promise<boolean> {
      const [row] = await db.select({ step: cardReversals.step }).from(cardReversals).where(and(eq(cardReversals.livemode, livemode), eq(cardReversals.tenantId, tenantId), eq(cardReversals.accountId, accountId), or(eq(cardReversals.state, "planned"), and(eq(cardReversals.state, "due"), gte(cardReversals.leaseExpiresAt, now))), except ? not(byStep(except)!) : undefined)).limit(1);
      return Boolean(row);
    },
    /** Every refund or dispute whose credit isn't settled yet, the oldest first. */
    async notReversed(): Promise<ReversalRow[]> {
      return db.select().from(cardReversals).where(ne(cardReversals.state, "done")).orderBy(asc(cardReversals.createdAt));
    },
  };
}

export type Store = ReturnType<typeof createStore>;
