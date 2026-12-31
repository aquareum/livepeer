CREATE TABLE "funding_readings" (
	"grant_id" text NOT NULL,
	"funded_usd" text NOT NULL,
	"seen_at" timestamp with time zone NOT NULL,
	"eth" text,
	CONSTRAINT "funding_readings_grant_id_funded_usd_pk" PRIMARY KEY("grant_id","funded_usd")
);
