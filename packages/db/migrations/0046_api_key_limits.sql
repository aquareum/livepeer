CREATE TABLE "api_key_spending" (
	"key_id" text NOT NULL,
	"ref" text NOT NULL,
	"generation_id" text,
	"credits" numeric(14, 4) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "api_key_spending_key_id_ref_pk" PRIMARY KEY("key_id","ref")
);
--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "limit_credits" integer;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "daily_limit_credits" integer;--> statement-breakpoint
ALTER TABLE "api_key_spending" ADD CONSTRAINT "api_key_spending_key_id_api_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "api_key_spending_key_created" ON "api_key_spending" USING btree ("key_id","created_at");