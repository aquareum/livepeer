CREATE TABLE "trusted_apps" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"redirect_uri" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "trusted_apps_redirect_uri_unique" UNIQUE("redirect_uri")
);
--> statement-breakpoint
ALTER TABLE "agent_connections" ADD COLUMN "trusted_app_id" text;--> statement-breakpoint
ALTER TABLE "agent_connections" ADD COLUMN "identity_sealed" text;--> statement-breakpoint
ALTER TABLE "agent_connections" ADD CONSTRAINT "agent_connections_trusted_app_id_trusted_apps_id_fk" FOREIGN KEY ("trusted_app_id") REFERENCES "public"."trusted_apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_connections_trusted_app_id" ON "agent_connections" USING btree ("trusted_app_id");