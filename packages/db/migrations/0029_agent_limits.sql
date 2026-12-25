CREATE TABLE "agent_spending" (
	"agent_id" text NOT NULL,
	"ref" text NOT NULL,
	"generation_id" text,
	"credits" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "agent_spending_agent_id_ref_pk" PRIMARY KEY("agent_id","ref")
);
--> statement-breakpoint
ALTER TABLE "agent_connections" ADD COLUMN "limit_credits" integer;--> statement-breakpoint
ALTER TABLE "agent_spending" ADD CONSTRAINT "agent_spending_agent_id_agent_connections_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agent_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_spending_agent_created" ON "agent_spending" USING btree ("agent_id","created_at");