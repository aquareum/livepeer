CREATE TABLE "builder_keys" (
	"user_id" text PRIMARY KEY NOT NULL,
	"key_id" text NOT NULL,
	"key_sealed" text NOT NULL,
	"issued_at" timestamp with time zone NOT NULL
);
