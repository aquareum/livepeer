ALTER TABLE "generations" ADD COLUMN "settle_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "generations" ADD COLUMN "given_back_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "generations_settle" ON "generations" USING btree ("settle_at");--> statement-breakpoint
CREATE INDEX "generations_given_back" ON "generations" USING btree ("user_id","given_back_at");