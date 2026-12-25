ALTER TABLE "agent_connections" ADD COLUMN "browser_session_id" text;--> statement-breakpoint
ALTER TABLE "agent_connections" ADD COLUMN "workspace_id" text;--> statement-breakpoint
ALTER TABLE "agent_connections" ADD CONSTRAINT "agent_connections_browser_session_id_browser_sessions_id_fk" FOREIGN KEY ("browser_session_id") REFERENCES "public"."browser_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_connections_browser_session_id" ON "agent_connections" USING btree ("browser_session_id");