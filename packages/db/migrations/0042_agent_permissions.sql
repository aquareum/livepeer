ALTER TABLE "team_agents" ADD COLUMN "permissions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
UPDATE "team_agents" SET "permissions" = jsonb_build_array(jsonb_build_object('kind', 'jobs', 'mode', 'own', 'per_day', "cancels_per_day")) WHERE "cancels_per_day" > 0;
