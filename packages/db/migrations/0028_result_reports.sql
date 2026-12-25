CREATE TABLE "result_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"media_id" text NOT NULL,
	"workspace_id" text,
	"kind" text NOT NULL,
	"app" text,
	"reason" text NOT NULL,
	"note" text,
	"state" text NOT NULL,
	"reporter_id" text,
	"key_name" text,
	"end_user" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "result_reports_one_open" ON "result_reports" USING btree ("reporter_id","media_id","end_user") WHERE "result_reports"."state" = 'open';--> statement-breakpoint
CREATE INDEX "result_reports_state_created_at" ON "result_reports" USING btree ("state","created_at");--> statement-breakpoint
CREATE INDEX "result_reports_media_id" ON "result_reports" USING btree ("media_id");