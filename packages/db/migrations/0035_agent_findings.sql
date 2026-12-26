CREATE TABLE "team_agent_findings" (
	"id" text PRIMARY KEY NOT NULL,
	"agent_id" text NOT NULL,
	"agent_name" text NOT NULL,
	"title" text NOT NULL,
	"detail" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by" text
);
--> statement-breakpoint
CREATE INDEX "team_agent_findings_agent" ON "team_agent_findings" USING btree ("agent_id","created_at");--> statement-breakpoint
CREATE INDEX "team_agent_findings_open" ON "team_agent_findings" USING btree ("closed_at");