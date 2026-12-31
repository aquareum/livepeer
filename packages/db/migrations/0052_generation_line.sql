ALTER TABLE "generations" ADD COLUMN "held_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "generations" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "generations_held" ON "generations" USING btree ("held_at");