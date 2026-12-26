CREATE TABLE "team_agent_cancels" (
	"job_id" text PRIMARY KEY NOT NULL,
	"agent_id" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "team_agents" ADD COLUMN "cancels_per_day" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "team_agent_cancels" ADD CONSTRAINT "team_agent_cancels_agent_id_team_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."team_agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "team_agent_cancels_agent_at" ON "team_agent_cancels" USING btree ("agent_id","at");