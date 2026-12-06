CREATE TABLE "person_invitation_joins" (
	"invitation_id" text NOT NULL,
	"user_id" text NOT NULL,
	"joined_at" timestamp with time zone NOT NULL,
	CONSTRAINT "person_invitation_joins_invitation_id_user_id_pk" PRIMARY KEY("invitation_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "person_invitations" (
	"id" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"token_hash" text NOT NULL,
	"max_uses" integer NOT NULL,
	"used" integer DEFAULT 0 NOT NULL,
	"invited_by" text,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "person_invitation_joins_user" ON "person_invitation_joins" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "person_invitations_token_hash" ON "person_invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "person_invitations_created_at" ON "person_invitations" USING btree ("created_at");