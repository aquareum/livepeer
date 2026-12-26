CREATE TABLE "service_alerts" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "service_alerts_open" ON "service_alerts" USING btree ("kind") WHERE "service_alerts"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "service_alerts_ended" ON "service_alerts" USING btree ("ended_at");