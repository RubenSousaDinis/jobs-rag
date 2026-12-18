-- hand-written: drizzle-kit does not emit extensions. PR 1d.
-- pg_prewarm reads a relation into shared buffers sequentially; the search service calls it on boot
-- for the two search indexes, and `pg_prewarm.autoprewarm` (deploy/self-hosted/compose.yaml) reloads
-- the buffer list after a restart. Only the corpus database needs it, but every database runs the
-- same migrations (spec §14), so a database that can't have it (not shipped, or no privilege, as on
-- a managed app database) gets a warning instead of a failed migration. The service's boot log line
-- is the loud signal there: "prewarm failed: 42883".
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_prewarm') THEN
    CREATE EXTENSION IF NOT EXISTS pg_prewarm;
  ELSE
    RAISE WARNING 'pg_prewarm is not available here; the search indexes will not be prewarmed';
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'no privilege to create pg_prewarm here; the search indexes will not be prewarmed';
END
$$;
