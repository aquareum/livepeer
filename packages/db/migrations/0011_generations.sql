CREATE TABLE "generations" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"workspace_id" text,
	"app" text NOT NULL,
	"job_id" text,
	"submission" jsonb NOT NULL,
	"profile" text NOT NULL,
	"request" jsonb NOT NULL,
	"inputs" jsonb NOT NULL,
	"state" text NOT NULL,
	"failure_code" text,
	"paid" boolean DEFAULT false NOT NULL,
	"media_id" text,
	"result_expires_at" timestamp with time zone,
	"checked_at" timestamp with time zone,
	"collecting_until" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "media_files" ADD COLUMN "source" text DEFAULT 'upload' NOT NULL;--> statement-breakpoint
ALTER TABLE "media_files" ADD COLUMN "app" text;--> statement-breakpoint
ALTER TABLE "media_files" ADD COLUMN "prompt" text;--> statement-breakpoint
CREATE INDEX "generations_owner_created" ON "generations" USING btree ("user_id","workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "generations_workspace_created" ON "generations" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "generations_state_checked" ON "generations" USING btree ("state","checked_at");