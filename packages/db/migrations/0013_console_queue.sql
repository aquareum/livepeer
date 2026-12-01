ALTER TABLE "alert_state" ADD COLUMN "queue_waiting" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "alert_state" ADD COLUMN "queue_last_seen_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "generations_job_id" ON "generations" USING btree ("job_id");