CREATE TABLE "api_key_notices" (
	"key_id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"host" text NOT NULL,
	"address_sealed" text NOT NULL,
	"last_at" timestamp with time zone,
	"problem" text,
	"tested_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "generations" ADD COLUMN "notice_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "generations" ADD COLUMN "notice_failures" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "generations_notice" ON "generations" USING btree ("user_id","notice_at");