ALTER TABLE "alert_state" ADD COLUMN "funds_level" text DEFAULT 'enough' NOT NULL;--> statement-breakpoint
ALTER TABLE "alert_state" ADD COLUMN "funds_funded_cents" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "alert_state" ADD COLUMN "funds_last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "alert_state" ADD COLUMN "funds_told" text[] DEFAULT '{}'::text[] NOT NULL;