CREATE TABLE "team_agents" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"added_by" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"paused_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"refused_operation" text,
	"refused_at" timestamp with time zone,
	CONSTRAINT "team_agents_token_hash_unique" UNIQUE("token_hash")
);
