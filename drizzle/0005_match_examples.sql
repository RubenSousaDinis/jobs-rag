CREATE TABLE "match_examples" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"made_at" timestamp with time zone NOT NULL,
	"day" date NOT NULL,
	"body" jsonb NOT NULL,
	CONSTRAINT "match_examples_day_key" UNIQUE("day")
);
