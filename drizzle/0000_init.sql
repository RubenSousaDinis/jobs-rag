-- hand-written: drizzle-kit does not emit extensions. pgvector provides halfvec and HNSW (spec §4).
CREATE EXTENSION IF NOT EXISTS vector;
--> statement-breakpoint
CREATE SCHEMA "eval";
--> statement-breakpoint
CREATE TABLE "chunks" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"job_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"heading" text NOT NULL,
	"text" text NOT NULL,
	"hash" text NOT NULL,
	"model" text NOT NULL,
	"embedding" halfvec(512),
	"tsv" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('english'::regconfig, coalesce("heading", '')), 'A') || setweight(to_tsvector('english'::regconfig, coalesce("text", '')), 'B')) STORED,
	"function" text NOT NULL,
	"seniority" text,
	"workplace" text,
	"countries" text[] DEFAULT '{}'::text[] NOT NULL,
	"regions" text[] DEFAULT '{}'::text[] NOT NULL,
	"salary_max_eur" integer,
	"published_at" timestamp with time zone,
	CONSTRAINT "chunks_job_id_hash_key" UNIQUE("job_id","hash"),
	CONSTRAINT "chunks_workplace_check" CHECK ("chunks"."workplace" is null or "chunks"."workplace" in ('remote', 'hybrid', 'onsite'))
);
--> statement-breakpoint
CREATE TABLE "companies" (
	"slug" text PRIMARY KEY NOT NULL,
	"ats" text DEFAULT 'ashby' NOT NULL,
	"name" text,
	"status" text DEFAULT 'live' NOT NULL,
	"source" text NOT NULL,
	"etag" text,
	"last_crawled_at" timestamp with time zone,
	"last_ok_at" timestamp with time zone,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"job_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "companies_status_check" CHECK ("companies"."status" in ('live', 'dead', 'blocked')),
	CONSTRAINT "companies_source_check" CHECK ("companies"."source" in ('openroles', 'seed'))
);
--> statement-breakpoint
CREATE TABLE "corpus_stats" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"chunk_count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "corpus_stats_single_row" CHECK ("corpus_stats"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "crawl_runs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"status" text DEFAULT 'running' NOT NULL,
	"tenants" integer DEFAULT 0 NOT NULL,
	"ok" integer DEFAULT 0 NOT NULL,
	"not_modified" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"jobs_added" integer DEFAULT 0 NOT NULL,
	"jobs_updated" integer DEFAULT 0 NOT NULL,
	"jobs_deleted" integer DEFAULT 0 NOT NULL,
	"chunks_embedded" integer DEFAULT 0 NOT NULL,
	"embed_tokens" integer DEFAULT 0 NOT NULL,
	"error" text,
	CONSTRAINT "crawl_runs_status_check" CHECK ("crawl_runs"."status" in ('running', 'ok', 'failed', 'aborted'))
);
--> statement-breakpoint
CREATE TABLE "eval"."chunks" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"job_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"heading" text NOT NULL,
	"text" text NOT NULL,
	"hash" text NOT NULL,
	"model" text NOT NULL,
	"embedding" halfvec(512),
	"tsv" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('english'::regconfig, coalesce("heading", '')), 'A') || setweight(to_tsvector('english'::regconfig, coalesce("text", '')), 'B')) STORED,
	"function" text NOT NULL,
	"seniority" text,
	"workplace" text,
	"countries" text[] DEFAULT '{}'::text[] NOT NULL,
	"regions" text[] DEFAULT '{}'::text[] NOT NULL,
	"salary_max_eur" integer,
	"published_at" timestamp with time zone,
	CONSTRAINT "eval_chunks_job_id_hash_key" UNIQUE("job_id","hash")
);
--> statement-breakpoint
CREATE TABLE "eval"."jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_slug" text NOT NULL,
	"title" text NOT NULL,
	"department" text,
	"team" text,
	"function" text NOT NULL,
	"seniority" text,
	"employment_type" text,
	"location" text NOT NULL,
	"countries" text[] DEFAULT '{}'::text[] NOT NULL,
	"regions" text[] DEFAULT '{}'::text[] NOT NULL,
	"workplace" text,
	"salary_min_eur" integer,
	"salary_max_eur" integer,
	"comp_summary" text,
	"published_at" timestamp with time zone,
	"job_url" text NOT NULL,
	"apply_url" text NOT NULL,
	"content_hash" text NOT NULL,
	"dedupe_key" text NOT NULL,
	"lang" text,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_slug" text NOT NULL,
	"title" text NOT NULL,
	"department" text,
	"team" text,
	"function" text NOT NULL,
	"seniority" text,
	"employment_type" text,
	"location" text NOT NULL,
	"countries" text[] DEFAULT '{}'::text[] NOT NULL,
	"regions" text[] DEFAULT '{}'::text[] NOT NULL,
	"workplace" text,
	"salary_min_eur" integer,
	"salary_max_eur" integer,
	"comp_summary" text,
	"published_at" timestamp with time zone,
	"job_url" text NOT NULL,
	"apply_url" text NOT NULL,
	"content_hash" text NOT NULL,
	"dedupe_key" text NOT NULL,
	"lang" text,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jobs_workplace_check" CHECK ("jobs"."workplace" is null or "jobs"."workplace" in ('remote', 'hybrid', 'onsite'))
);
--> statement-breakpoint
CREATE TABLE "llm_usage" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cache_read" integer DEFAULT 0 NOT NULL,
	"cache_write" integer DEFAULT 0 NOT NULL,
	"cost_usd" numeric(12, 6) DEFAULT '0' NOT NULL,
	"ms" integer,
	"outcome" text NOT NULL,
	"ip_hash" text
);
--> statement-breakpoint
CREATE TABLE "query_cache" (
	"hash" text PRIMARY KEY NOT NULL,
	"model" text NOT NULL,
	"text" text NOT NULL,
	"embedding" halfvec(512),
	"parsed" jsonb,
	"created_at" date DEFAULT current_date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limits_pkey" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE TABLE "term_stats" (
	"word" text PRIMARY KEY NOT NULL,
	"ndoc" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chunks" ADD CONSTRAINT "chunks_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval"."chunks" ADD CONSTRAINT "chunks_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "eval"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_company_slug_companies_slug_fk" FOREIGN KEY ("company_slug") REFERENCES "public"."companies"("slug") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chunks_embedding_hnsw_idx" ON "chunks" USING hnsw ("embedding" halfvec_cosine_ops);--> statement-breakpoint
CREATE INDEX "chunks_tsv_idx" ON "chunks" USING gin ("tsv");--> statement-breakpoint
CREATE INDEX "chunks_job_id_idx" ON "chunks" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "chunks_published_at_idx" ON "chunks" USING btree ("published_at");--> statement-breakpoint
CREATE INDEX "chunks_salary_max_eur_idx" ON "chunks" USING btree ("salary_max_eur");--> statement-breakpoint
CREATE INDEX "chunks_countries_idx" ON "chunks" USING gin ("countries");--> statement-breakpoint
CREATE INDEX "chunks_regions_idx" ON "chunks" USING gin ("regions");--> statement-breakpoint
CREATE INDEX "chunks_function_seniority_idx" ON "chunks" USING btree ("function","seniority");--> statement-breakpoint
CREATE INDEX "chunks_hash_model_idx" ON "chunks" USING btree ("hash","model");--> statement-breakpoint
CREATE INDEX "eval_chunks_embedding_hnsw_idx" ON "eval"."chunks" USING hnsw ("embedding" halfvec_cosine_ops);--> statement-breakpoint
CREATE INDEX "eval_chunks_tsv_idx" ON "eval"."chunks" USING gin ("tsv");--> statement-breakpoint
CREATE INDEX "eval_chunks_job_id_idx" ON "eval"."chunks" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "eval_chunks_published_at_idx" ON "eval"."chunks" USING btree ("published_at");--> statement-breakpoint
CREATE INDEX "eval_chunks_salary_max_eur_idx" ON "eval"."chunks" USING btree ("salary_max_eur");--> statement-breakpoint
CREATE INDEX "eval_chunks_countries_idx" ON "eval"."chunks" USING gin ("countries");--> statement-breakpoint
CREATE INDEX "eval_chunks_regions_idx" ON "eval"."chunks" USING gin ("regions");--> statement-breakpoint
CREATE INDEX "eval_chunks_function_seniority_idx" ON "eval"."chunks" USING btree ("function","seniority");--> statement-breakpoint
CREATE INDEX "eval_chunks_hash_model_idx" ON "eval"."chunks" USING btree ("hash","model");--> statement-breakpoint
CREATE INDEX "eval_jobs_company_slug_idx" ON "eval"."jobs" USING btree ("company_slug");--> statement-breakpoint
CREATE INDEX "eval_jobs_dedupe_key_idx" ON "eval"."jobs" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "eval_jobs_content_hash_idx" ON "eval"."jobs" USING btree ("content_hash");--> statement-breakpoint
CREATE INDEX "jobs_company_slug_idx" ON "jobs" USING btree ("company_slug");--> statement-breakpoint
CREATE INDEX "jobs_dedupe_key_idx" ON "jobs" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "jobs_content_hash_idx" ON "jobs" USING btree ("content_hash");--> statement-breakpoint
-- hand-written: the one row of corpus_stats exists from the start, so the term_stats rebuild only UPDATEs it.
INSERT INTO "corpus_stats" ("id", "chunk_count") VALUES (1, 0);