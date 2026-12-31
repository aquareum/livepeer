CREATE TABLE "customer_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"job_id" text,
	"account_id" text NOT NULL,
	"customer" text,
	"app" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"cost_usd" numeric(18, 9),
	"failed_usd" numeric(18, 9) DEFAULT 0 NOT NULL,
	"check_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "customer_jobs_created" ON "customer_jobs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "customer_jobs_account_created" ON "customer_jobs" USING btree ("account_id","created_at");--> statement-breakpoint
CREATE INDEX "customer_jobs_customer" ON "customer_jobs" USING btree ("account_id","customer");--> statement-breakpoint
CREATE INDEX "customer_jobs_job_id" ON "customer_jobs" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "customer_jobs_check" ON "customer_jobs" USING btree ("check_at");