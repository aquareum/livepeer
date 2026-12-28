CREATE TABLE "card_reversals" (
	"livemode" boolean NOT NULL,
	"payment_intent_id" text NOT NULL,
	"step" integer NOT NULL,
	"tenant_id" text NOT NULL,
	"account_id" text NOT NULL,
	"kind" text NOT NULL,
	"owed_usd_micros" bigint NOT NULL,
	"moved_usd_micros" bigint DEFAULT 0 NOT NULL,
	"allocation_id" text,
	"leaves_usd_micros" bigint,
	"label" text,
	"paused" boolean,
	"state" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"next_attempt_at" timestamp with time zone,
	"lease_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "card_reversals_livemode_payment_intent_id_step_pk" PRIMARY KEY("livemode","payment_intent_id","step"),
	CONSTRAINT "card_reversals_amount" CHECK ("card_reversals"."owed_usd_micros" > 0 and "card_reversals"."moved_usd_micros" >= 0 and "card_reversals"."moved_usd_micros" <= "card_reversals"."owed_usd_micros"),
	CONSTRAINT "card_reversals_state" CHECK ("card_reversals"."state" in ('due', 'planned', 'done', 'needs_person')),
	CONSTRAINT "card_reversals_plan" CHECK ("card_reversals"."state" <> 'planned' or ("card_reversals"."allocation_id" is not null and "card_reversals"."leaves_usd_micros" is not null))
);
--> statement-breakpoint
ALTER TABLE "card_payments" DROP CONSTRAINT "card_payments_state";--> statement-breakpoint
CREATE INDEX "card_reversals_due" ON "card_reversals" USING btree ("next_attempt_at") WHERE "card_reversals"."next_attempt_at" is not null;--> statement-breakpoint
CREATE INDEX "card_reversals_account" ON "card_reversals" USING btree ("tenant_id","account_id");--> statement-breakpoint
ALTER TABLE "card_payments" ADD CONSTRAINT "card_payments_state" CHECK ("card_payments"."state" in ('received', 'retry_due', 'added', 'needs_person', 'refunded'));