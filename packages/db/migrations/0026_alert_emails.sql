CREATE TABLE "email_outbox" (
	"seq" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "email_outbox_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "operators" ADD COLUMN "email_alerts" text[];--> statement-breakpoint
ALTER TABLE "operators" ADD COLUMN "emailed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "operators" ADD COLUMN "email_problem" text;--> statement-breakpoint
ALTER TABLE "operators" ADD COLUMN "email_tested_at" timestamp with time zone;