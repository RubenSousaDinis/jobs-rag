-- hand-written: drizzle-kit does not model column storage. PR 1f (#68).
-- Keep what a search ranks by in the heap tuple, out of TOAST. Measured on a 487k-row stand-in
-- (PR 1f body): with the defaults, 66% of embeddings and 28% of tsvs sat in TOAST once a row passed
-- ~2 KB, and every HNSW candidate's `embedding <=> q` and every text candidate's ts_rank_cd cost a
-- random TOAST read (~135 and ~480-960 per search). Embedding alone PLAIN pushed the tsvs out
-- instead and doubled the text side's reads, so both move:
--   embedding PLAIN: never compressed, never moved out (1 KB at 512 dims).
--   tsv MAIN: compressed inline if that helps, moved out only as a last resort.
-- The text (EXTENDED) goes to TOAST first; it is only read for the rows a search returns.
-- This governs rows written from now on. Existing rows keep their layout until
-- `pnpm ops:rewrite-chunks` rewrites the table (VACUUM FULL). SET STORAGE itself is a catalog
-- update under a brief ACCESS EXCLUSIVE lock.
ALTER TABLE "chunks" ALTER COLUMN "embedding" SET STORAGE PLAIN;--> statement-breakpoint
ALTER TABLE "chunks" ALTER COLUMN "tsv" SET STORAGE MAIN;--> statement-breakpoint
ALTER TABLE "eval"."chunks" ALTER COLUMN "embedding" SET STORAGE PLAIN;--> statement-breakpoint
ALTER TABLE "eval"."chunks" ALTER COLUMN "tsv" SET STORAGE MAIN;
