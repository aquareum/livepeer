CREATE TABLE "team_agent_claims" (
	"job_id" text PRIMARY KEY NOT NULL,
	"agent_id" text NOT NULL,
	"claimed_at" timestamp with time zone NOT NULL,
	"until" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "team_agents" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "team_agent_claims" ADD CONSTRAINT "team_agent_claims_agent_id_team_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."team_agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "team_agent_claims_agent" ON "team_agent_claims" USING btree ("agent_id");