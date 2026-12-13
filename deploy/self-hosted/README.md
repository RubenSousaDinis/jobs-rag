# Self-hosted: corpus database and search service

The corpus database (Postgres 17 + pgvector) and the search service (`pnpm service`), on the
self-hosted machine. The Vercel app reaches the service over HTTPS through a tunnel that runs on the
host and points at `127.0.0.1:${SEARCH_SERVICE_PUBLISH_PORT}`. The database publishes no port.
Design: `docs/spec.md` §14.

## Start it

From this folder (`deploy/self-hosted/`):

```sh
cp .env.example .env    # then fill in every required value; see the comments in it
docker compose up -d db && docker compose run --rm service pnpm db:migrate
docker compose up -d service
```

Check it from the host:

```sh
curl -s http://127.0.0.1:$SEARCH_SERVICE_PUBLISH_PORT/v1/health    # no secret needed
```

The whole deployment, both sides, in order (variables, restoring a dump, migrations, the checks
after): `deploy/README.md`.

## Memory

The database container has a hard memory limit, swap included, and Postgres is sized inside it
(`compose.yaml` explains each setting). The defaults fit a machine that gives the database about
2.5 GB: limit 2 GB, `shared_buffers` 512MB, `maintenance_work_mem` 512MB (one HNSW build), one
parallel maintenance worker, `work_mem` 16MB. Change them together in `.env` (`DB_MEMORY_LIMIT`,
`DB_SHARED_BUFFERS`, `DB_EFFECTIVE_CACHE_SIZE`, `DB_MAINTENANCE_WORK_MEM`,
`DB_MAX_PARALLEL_MAINTENANCE_WORKERS`, `DB_WORK_MEM`, `DB_SHM_SIZE`). The service and the batch
commands share `SERVICE_MEMORY_LIMIT` (768 MB by default).

## Deploy order

The service and the Vercel app deploy separately, and the app parses the service's answer with
`searchResultSchema` (`src/lib/rag/search-schema.ts`), which drops keys it doesn't know. So:

- **Deploy the service first.** A new field, or a new value in a closed list, is optional in the
  app's schema until both sides are out.
- Removing or renaming a field: the app first (stop reading it), then the service.

## The batch commands

The same image runs them, against the same database:

```sh
docker compose run --rm service pnpm tenants:sync
docker compose run --rm service pnpm crawl --limit 20 --no-embed
docker compose run --rm service pnpm embed --dry-run
```

A real `pnpm embed` spends free Voyage tokens and needs `--max-tokens N`; see the project's
CLAUDE.md (Money) before running one.

## What it is not

- Not the tunnel: that is set up on the host, outside this repository.
- Not the daily schedule (PR 11).
- Nothing in this folder may name or locate the machine; values live in the untracked `.env` only.
