CREATE TABLE "characters" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"owner_id" text NOT NULL,
	"workspace_id" text,
	"name" text NOT NULL,
	"tagline" text NOT NULL,
	"description" text NOT NULL,
	"greeting" text NOT NULL,
	"look" text NOT NULL,
	"visibility" text NOT NULL,
	"mature" boolean NOT NULL,
	"held_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "character_blocks" ADD COLUMN "author_id" text;--> statement-breakpoint
ALTER TABLE "character_reports" ADD COLUMN "author_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "characters_slug" ON "characters" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "characters_owner_created" ON "characters" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "characters_visibility_created" ON "characters" USING btree ("visibility","created_at");