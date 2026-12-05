ALTER TABLE "characters" ADD COLUMN "picture_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "characters" ADD COLUMN "rights_confirmed_at" timestamp with time zone;