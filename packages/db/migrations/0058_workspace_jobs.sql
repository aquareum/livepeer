CREATE TABLE "workspace_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"job_id" text,
	"workspace_id" text NOT NULL,
	"user_id" text,
	"key_id" text,
	"app" text NOT NULL,
	"credits" numeric(14, 4) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"cost_usd" numeric(18, 9),
	"failed_usd" numeric(18, 9) DEFAULT 0 NOT NULL,
	"check_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN "limit_credits" numeric(14, 4);--> statement-breakpoint
ALTER TABLE "workspace_jobs" ADD CONSTRAINT "workspace_jobs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workspace_jobs_person" ON "workspace_jobs" USING btree ("workspace_id","user_id","created_at");--> statement-breakpoint
CREATE INDEX "workspace_jobs_user" ON "workspace_jobs" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "workspace_jobs_check" ON "workspace_jobs" USING btree ("check_at");