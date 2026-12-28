import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

const at = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/**
 * One row per Stripe payment this service has seen paid, saying how far it has got to being added. It is a
 * record of Stripe's payments and never of anyone's balance: balances are the clearinghouse's.
 */
export const cardPayments = pgTable(
  "card_payments",
  {
    /** False for Stripe's test mode, whose ids are kept apart from real ones. */
    livemode: boolean("livemode").notNull(),
    paymentIntentId: text("payment_intent_id").notNull(),
    checkoutId: text("checkout_id").notNull(),
    /** Whose funds it adds to: the clearinghouse's id for them, fixed when the payment was started. */
    tenantId: text("tenant_id").notNull(),
    /** Which of the tenant's accounts it is for, when a customer paid. Null when the tenant paid for its own funds. */
    accountId: text("account_id"),
    /** What was paid: millionths of a US dollar, before Stripe's fee. */
    amountUsdMicros: bigint("amount_usd_micros", { mode: "bigint" }).notNull(),
    /** What it adds. Less than was paid where the tenant keeps a margin. */
    addsUsdMicros: bigint("adds_usd_micros", { mode: "bigint" }).notNull(),
    state: text("state", { enum: ["received", "retry_due", "added", "needs_person", "refunded"] }).notNull(),
    /** How many tries have failed. */
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    nextAttemptAt: at("next_attempt_at"),
    /** Until when one worker has this payment to itself. */
    leaseExpiresAt: at("lease_expires_at"),
    addedAt: at("added_at"),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.livemode, table.paymentIntentId] }),
    index("card_payments_due").on(table.nextAttemptAt).where(sql`${table.nextAttemptAt} is not null`),
    check("card_payments_amount", sql`${table.amountUsdMicros} > 0 and ${table.addsUsdMicros} > 0`),
    check("card_payments_state", sql`${table.state} in ('received', 'retry_due', 'added', 'needs_person', 'refunded')`),
    check("card_payments_added", sql`(${table.state} = 'added') = (${table.addedAt} is not null)`),
  ],
);

/**
 * What Stripe has given back of a customer's payment, one row for each time that changed: a refund or a dispute takes credit back, and a
 * refund that failed or a dispute that was won returns it. They are carried out in order.
 */
export const cardReversals = pgTable(
  "card_reversals",
  {
    livemode: boolean("livemode").notNull(),
    paymentIntentId: text("payment_intent_id").notNull(),
    /** Its place among this payment's, from 1. */
    step: integer("step").notNull(),
    tenantId: text("tenant_id").notNull(),
    accountId: text("account_id").notNull(),
    kind: text("kind", { enum: ["take", "give"] }).notNull(),
    /** The credit the change in Stripe comes to. */
    owedUsdMicros: bigint("owed_usd_micros", { mode: "bigint" }).notNull(),
    /** What of that was moved. Less than is owed where the customer had already spent it. */
    movedUsdMicros: bigint("moved_usd_micros", { mode: "bigint" }).notNull().default(sql`0`),
    /** For a take: the allocation it ends, and what the one after it starts with. Kept before anything is ended. */
    allocationId: text("allocation_id"),
    leavesUsdMicros: bigint("leaves_usd_micros", { mode: "bigint" }),
    label: text("label"),
    paused: boolean("paused"),
    state: text("state", { enum: ["due", "planned", "done", "needs_person"] }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    nextAttemptAt: at("next_attempt_at"),
    leaseExpiresAt: at("lease_expires_at"),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.livemode, table.paymentIntentId, table.step] }),
    index("card_reversals_due").on(table.nextAttemptAt).where(sql`${table.nextAttemptAt} is not null`),
    index("card_reversals_account").on(table.tenantId, table.accountId),
    check("card_reversals_amount", sql`${table.owedUsdMicros} > 0 and ${table.movedUsdMicros} >= 0 and ${table.movedUsdMicros} <= ${table.owedUsdMicros}`),
    check("card_reversals_state", sql`${table.state} in ('due', 'planned', 'done', 'needs_person')`),
    check("card_reversals_plan", sql`${table.state} <> 'planned' or (${table.allocationId} is not null and ${table.leavesUsdMicros} is not null)`),
  ],
);
