CREATE TABLE "card_payments" (
	"livemode" boolean NOT NULL,
	"payment_intent_id" text NOT NULL,
	"checkout_id" text NOT NULL,
	"tenant_id" text NOT NULL,
	"account_id" text,
	"amount_usd_micros" bigint NOT NULL,
	"adds_usd_micros" bigint NOT NULL,
	"state" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"next_attempt_at" timestamp with time zone,
	"lease_expires_at" timestamp with time zone,
	"added_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "card_payments_livemode_payment_intent_id_pk" PRIMARY KEY("livemode","payment_intent_id"),
	CONSTRAINT "card_payments_amount" CHECK ("card_payments"."amount_usd_micros" > 0 and "card_payments"."adds_usd_micros" > 0),
	CONSTRAINT "card_payments_state" CHECK ("card_payments"."state" in ('received', 'retry_due', 'added', 'needs_person')),
	CONSTRAINT "card_payments_added" CHECK (("card_payments"."state" = 'added') = ("card_payments"."added_at" is not null))
);
--> statement-breakpoint
CREATE INDEX "card_payments_due" ON "card_payments" USING btree ("next_attempt_at") WHERE "card_payments"."next_attempt_at" is not null;