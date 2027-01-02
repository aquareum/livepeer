ALTER TABLE "characters" ADD COLUMN "shared" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "media_files" ADD COLUMN "shared_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "characters_workspace" ON "characters" USING btree ("workspace_id");