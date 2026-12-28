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
    state: text("state", { enum: ["received", "retry_due", "added", "needs_person"] }).notNull(),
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
    check("card_payments_state", sql`${table.state} in ('received', 'retry_due', 'added', 'needs_person')`),
    check("card_payments_added", sql`(${table.state} = 'added') = (${table.addedAt} is not null)`),
  ],
);
