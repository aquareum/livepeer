CREATE TABLE "agent_connections" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"client_hash" text NOT NULL,
	"name" text NOT NULL,
	"redirect_uri" text NOT NULL,
	"code_hash" text,
	"code_challenge" text,
	"code_expires_at" timestamp with time zone,
	"refresh_hash" text,
	"previous_hash" text,
	"rotated_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"last_used_at" timestamp with time zone NOT NULL,
	"held_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "agent_connections_code_hash" ON "agent_connections" USING btree ("code_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_connections_refresh_hash" ON "agent_connections" USING btree ("refresh_hash");--> statement-breakpoint
CREATE INDEX "agent_connections_previous_hash" ON "agent_connections" USING btree ("previous_hash");--> statement-breakpoint
CREATE INDEX "agent_connections_user_id" ON "agent_connections" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "agent_connections_last_used_at" ON "agent_connections" USING btree ("last_used_at");