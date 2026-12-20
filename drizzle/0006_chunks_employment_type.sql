-- Partly hand-written: drizzle-kit wrote the two ADD COLUMN and the two CREATE INDEX lines. PR 5t (#184).
-- Employment type is copied onto chunks, like function, seniority and the other filter columns, and
-- indexed. It was read from jobs by primary key once per chunk checked, and with a rare value
-- (part-time) the candidate count, the text side and the HNSW walk each checked tens of thousands
-- of chunks: the server ran past the 4 s search deadline.
--
-- The backfill is a table rewrite, not an UPDATE. An UPDATE of every row writes a new version of
-- each one, and with full pages every new version goes into every index, the HNSW graph included,
-- one insert at a time: on the 487k-chunk stand-in it was still running after 13 minutes and was
-- stopped. ALTER COLUMN ... TYPE with a USING expression rewrites the table once and rebuilds each
-- index in bulk, as 0004 did; USING can't hold a subquery, so the lookup is a temporary function
-- (pg_temp: gone when the migration's session ends). The column only gains values: every other
-- column of every row is copied as it was.
--
-- Cost on the corpus database: an ACCESS EXCLUSIVE lock on chunks for the rewrite (searches and the
-- crawl wait), a new copy of the table and its indexes on disk until commit, and an HNSW build. The
-- measured time on the stand-in is in the PR 5t description. maintenance_work_mem as in 0004. On a
-- database with no chunks (the app database) every statement is instant.
SET LOCAL maintenance_work_mem = '512MB';--> statement-breakpoint
CREATE FUNCTION pg_temp.job_employment_type(job uuid) RETURNS text LANGUAGE sql STABLE AS $$ SELECT employment_type FROM public.jobs WHERE id = job $$;--> statement-breakpoint
CREATE FUNCTION pg_temp.eval_job_employment_type(job uuid) RETURNS text LANGUAGE sql STABLE AS $$ SELECT employment_type FROM eval.jobs WHERE id = job $$;--> statement-breakpoint
ALTER TABLE "chunks" ADD COLUMN "employment_type" text;--> statement-breakpoint
ALTER TABLE "chunks" ALTER COLUMN "employment_type" SET DATA TYPE text USING pg_temp.job_employment_type("job_id");--> statement-breakpoint
ALTER TABLE "eval"."chunks" ADD COLUMN "employment_type" text;--> statement-breakpoint
ALTER TABLE "eval"."chunks" ALTER COLUMN "employment_type" SET DATA TYPE text USING pg_temp.eval_job_employment_type("job_id");--> statement-breakpoint
CREATE INDEX "chunks_employment_type_idx" ON "chunks" USING btree ("employment_type");--> statement-breakpoint
CREATE INDEX "eval_chunks_employment_type_idx" ON "eval"."chunks" USING btree ("employment_type");
