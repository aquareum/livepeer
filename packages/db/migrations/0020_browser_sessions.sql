CREATE TABLE "browser_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"operator_source" text,
	"builder_key_sealed" text,
	"identity_sealed" text NOT NULL,
	"workspace_id" text,
	"authenticated_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"last_used_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "browser_sessions_token_hash" ON "browser_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "browser_sessions_user_id" ON "browser_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "browser_sessions_last_used_at" ON "browser_sessions" USING btree ("last_used_at");