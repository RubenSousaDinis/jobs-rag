-- Partly hand-written: drizzle-kit wrote the two SET DATA TYPE lines, without USING. PR 1g (#68).
-- Chunks are searched at 256 dimensions: each stored 512-d vector becomes its first 256 values,
-- renormalised, the same cut toStoredVector applies to every new chunk and query. The 512-d values
-- are not kept anywhere: getting them back means embedding every chunk again (Voyage tokens).
--
-- One table rewrite and one HNSW build per table, on purpose. The HNSW index is dropped first, so
-- ALTER TYPE's rewrite (which also rebuilds the other indexes) doesn't build it at 256 only to have
-- it built again; it is created once at the end, with the same (default) parameters as 0000. The
-- rewrite also stores every row under 0003's settings (embedding PLAIN, tsv MAIN), so 0003 needs
-- no VACUUM FULL of its own. SET STORAGE PLAIN is repeated in the same statement because a type
-- change resets the column's storage to the new type's default (EXTERNAL for halfvec); in one
-- ALTER TABLE it is applied before the rewrite, so rows are written inline.
--
-- Cost on the corpus database: an ACCESS EXCLUSIVE lock on chunks for the whole migration (searches
-- and the crawl wait), a full new copy of the table and its indexes on disk until commit, and an
-- HNSW build. maintenance_work_mem is raised for this transaction only: the 256-d graph at 487k
-- chunks measured ~390 MB on the stand-in, and a build that doesn't fit in memory is many times
-- slower. 512MB, not more: the server's database container is capped at 3 GB with 2 GB of shared
-- buffers. On a database with no chunks (the app database) every statement is instant.
SET LOCAL maintenance_work_mem = '512MB';--> statement-breakpoint
DROP INDEX IF EXISTS "chunks_embedding_hnsw_idx";--> statement-breakpoint
ALTER TABLE "chunks" ALTER COLUMN "embedding" SET DATA TYPE halfvec(256) USING l2_normalize(subvector("embedding", 1, 256))::halfvec(256), ALTER COLUMN "embedding" SET STORAGE PLAIN;--> statement-breakpoint
CREATE INDEX "chunks_embedding_hnsw_idx" ON "chunks" USING hnsw ("embedding" halfvec_cosine_ops);--> statement-breakpoint
DROP INDEX IF EXISTS "eval"."eval_chunks_embedding_hnsw_idx";--> statement-breakpoint
ALTER TABLE "eval"."chunks" ALTER COLUMN "embedding" SET DATA TYPE halfvec(256) USING l2_normalize(subvector("embedding", 1, 256))::halfvec(256), ALTER COLUMN "embedding" SET STORAGE PLAIN;--> statement-breakpoint
CREATE INDEX "eval_chunks_embedding_hnsw_idx" ON "eval"."chunks" USING hnsw ("embedding" halfvec_cosine_ops);
