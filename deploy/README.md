# Deploying jobs-rag: the checklist

Two sides, as `docs/spec.md` §14 draws them:

```
browser ─ Vercel: pages, rate limits, both LLM steps
             ├─ app database (managed Postgres): rate_limits, llm_usage, query_cache.parsed
             └─ HTTPS + bearer secret ─ the tunnel ─ search service ─ corpus database
                                                    (both on the self-hosted machine)
```

Nothing in this repository names or locates a real deployment. Every value below is a placeholder
such as `<service-hostname>`; the real ones live only in Vercel's environment settings and in the
untracked `deploy/self-hosted/.env` on the machine.

## 1. The variables, and nothing else

**Vercel** (Project → Settings → Environment Variables):

| Name | What | Notes |
|---|---|---|
| `IP_HASH_SECRET` | 32+ random characters (`openssl rand -hex 32`) | **Set first.** Without it the limiter fails closed and every search shows as paused (words only) |
| `APP_DATABASE_URL` | the app database's connection string | The app database only. `DATABASE_URL` is **not** set on Vercel: the app never holds the corpus database's URL |
| `SEARCH_SERVICE_URL` | `https://<service-hostname>` | The base; the app adds `/v1/search`, `/v1/residence` and `/v1/corpus`. A path prefix is kept |
| `SEARCH_SERVICE_SECRET` | the same value as on the machine | 32+ characters |
| `PAGE_LOADS` | `on` to count page loads (`pnpm visits`); unset before | Unset (or anything but `on`): nothing is counted and no connection is opened for it. Set it after section 4's migration of the app database and a look at its compute hours: every counted load wakes that database. A change takes a redeploy |
| the model key | later (PRs 9b, 10b) | Until then the match says "not set up" and no sentence is read |
| `SITE_INDEXABLE` | `1` on launch day, **Production only**; unset before | Unset (or anything but `1`): every page is `noindex, nofollow`. `1`: home, `/eval` and `/about` become indexable; `/search` and `/match` stay `noindex, nofollow` always. Section 7 |

Not on Vercel: `DATABASE_URL`, `VOYAGE_API_KEY`, `SEARCH_UI_TEST_STATES`.

The functions run in London (`vercel.json`, `regions`): the app database is in London and the
machine is a short hop away, while Vercel's default is US East. A project setting alone does not
move a redeploy; the file does. `APP_DATABASE_URL` is the app database's **direct** address: the
app sends `statement_timeout` as a startup parameter, which a transaction pooler may refuse.

**The self-hosted machine** (`deploy/self-hosted/.env`, untracked, never committed):

| Name | What |
|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | the corpus database's own credentials; a password without URL-special characters (`openssl rand -hex 24`) |
| `SEARCH_SERVICE_SECRET` | 32+ characters; the service refuses to start without it |
| `SEARCH_SERVICE_PUBLISH_PORT` | the local port the tunnel points at, on 127.0.0.1 only |
| `SEARCH_SERVICE_IMAGE` | the image GitHub built, by commit SHA (`self-hosted/README.md`, "Deploy a new version"); unset, a local build, which the server must not run |
| `VOYAGE_API_KEY` | optional; without it every search is text-only and says so |
| `VOYAGE_TOKEN_CEILING` | required by any batch command that embeds; the most tokens all runs recorded in this database may total, a lower bound of the account's use (`self-hosted/README.md`, "The token ceiling") |
| `SERVICE_HEALTH_SECRET` | optional; 32+ characters, not `SEARCH_SERVICE_SECRET`; opens health's crawl details for the alarm (PR 11b) |
| `CRAWL_DAILY_MAX_TOKENS` | required by the daily crawl (`crawler` service); each day's `--max-tokens` |
| `CRAWLER_MEMORY_LIMIT` | optional; the crawler's memory cap, 768m by default |
| `DB_MEMORY_LIMIT`, `DB_SHARED_BUFFERS`, `DB_EFFECTIVE_CACHE_SIZE`, `DB_MAINTENANCE_WORK_MEM`, `DB_MAX_PARALLEL_MAINTENANCE_WORKERS`, `DB_WORK_MEM`, `DB_SHM_SIZE`, `SERVICE_MEMORY_LIMIT` | optional; the defaults in `compose.yaml` fit a machine that gives the database about 2.5 GB |

**GitHub** (repository → Settings → Secrets and variables → Actions), for the crawl alarm (PR 11b)
and the search alarm (PR 11e), which reuses the same two:

| Name | What |
|---|---|
| `CRAWL_ALARM_URL` | `https://<service-hostname>`, the same base as `SEARCH_SERVICE_URL` |
| `CRAWL_ALARM_SECRET` | the machine's `SERVICE_HEALTH_SECRET`. Never `SEARCH_SERVICE_SECRET`: CI must not hold the secret that opens search |

## 2. The order

1. **Machine:** pull the image, fill `.env`, start the database, migrate it, restore the corpus (sections 3–4), start
   the service. Check it from the host (section 5, first two checks).
2. **Machine:** add the tunnel route to `127.0.0.1:<SEARCH_SERVICE_PUBLISH_PORT>`. The tunnel is set
   up outside this repository.
3. **App database:** create it, then migrate it from any machine with the repository (section 4).
4. **Vercel:** `IP_HASH_SECRET` first, then `APP_DATABASE_URL`, `SEARCH_SERVICE_URL`,
   `SEARCH_SERVICE_SECRET`. Deploy.
5. Run the checks after (section 5) and the two measurements (section 6).

The service deploys before the app whenever both change (`self-hosted/README.md`, "Deploy order").

## 3. Restore a dump into the corpus database

The database publishes no port, so a dump goes in through the container. On the machine where the
dump is made (the pilot, for example):

```sh
# The corpus only. The app side's tables stay behind (they belong to the app database), and so does
# corpus_stats: the first migration seeds its one row, so restoring it would collide.
pg_dump --format=custom --data-only --schema=public \
  --exclude-table-data=rate_limits --exclude-table-data=llm_usage --exclude-table-data=corpus_stats \
  --dbname="<source database URL>" --file=corpus.dump
```

Copy `corpus.dump` to the self-hosted machine, then from `deploy/self-hosted/`:

```sh
docker compose up -d db
docker image inspect $(docker compose config --images) >/dev/null && \
docker compose run --rm service pnpm db:migrate   # the schema, from this repository's migrations
docker compose exec -T db sh -c 'pg_restore --data-only --disable-triggers --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < corpus.dump
docker compose run --rm service pnpm term-stats   # rebuilds term_stats and corpus_stats
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "analyze"'
```

Data only, into a schema the migrations built: the migration table on the machine stays the one
`pnpm db:migrate` wrote, so the next migration applies normally. The source must be at the same
migration as the checkout (`select count(*) from drizzle.__drizzle_migrations` on both). The dump
carries the id sequences, so new rows continue after the restored ones. The indexes, the HNSW one
included, are built as the rows go in, under the memory caps of `compose.yaml`. Rehearsed in PR 1b
on the fixture corpus (identical row checksums for `jobs` and `chunks`, same sequence positions);
not yet on the pilot's 3 GB.

## 4. Migrations, on each database

Both databases get the same migrations (spec §14); the tables one side does not use stay empty.

```sh
# Corpus database, on the machine (from deploy/self-hosted/):
# `run` builds a missing image, so this stops first if it isn't on the disk.
docker image inspect $(docker compose config --images) >/dev/null && \
docker compose run --rm service pnpm db:migrate

# App database, from any checkout of the repository. --app reads APP_DATABASE_URL:
read -rs APP_DATABASE_URL && export APP_DATABASE_URL   # paste it; it stays out of shell history
pnpm db:migrate --app
```

`pnpm db:migrate` with no flag migrates `DATABASE_URL` (or the local Docker database when unset), as
it always has. Each prints which database it migrated, with the password masked. A second run is a
no-op.

## 5. The checks after

```sh
# On the machine, from the host: health needs no secret and answers {"database":"ok"}.
curl -s http://127.0.0.1:<SEARCH_SERVICE_PUBLISH_PORT>/v1/health

# The database publishes nothing: this prints nothing.
docker compose port db 5432

# From anywhere: the service without the secret answers 401.
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'content-type: application/json' \
  -d '{"query":"data engineer"}' https://<service-hostname>/v1/search          # 401

# From anywhere, with the secret: 200 and jobs.
curl -s -X POST -H 'content-type: application/json' -H "authorization: Bearer $SEARCH_SERVICE_SECRET" \
  -d '{"query":"data engineer","mode":"text"}' https://<service-hostname>/v1/search | head -c 300

# From another device on the same network: the database port is closed.
nc -vz -w 3 <self-hosted-machine-lan-address> 5432                              # refused or timed out

# The service's idle memory.
docker stats --no-stream
```

Then in the deployed app: the home page shows the corpus counts; a search returns jobs; a second
search from the same address is counted (`select action, scope, count from rate_limits` on the app
database); `/match` says it is not set up.

## 6. The two measurements

From any machine with the repository. Both print numbers only, never a URL or a secret.

```sh
# The hop: 20 text searches and 20 corpus reads through the tunnel (no Voyage tokens).
SEARCH_SERVICE_URL=https://<service-hostname> SEARCH_SERVICE_SECRET=... pnpm measure:hop

# The first limit check after the app database has been idle (5 samples; 10 minutes each = 50 min).
APP_DATABASE_URL=... IP_HASH_SECRET=... pnpm measure:cold-limit --idle-minutes 10
```

`measure:cold-limit` writes two `rate_limits` rows per sample for the documentation address
192.0.2.1, and says when a check took longer than the app's 1.5 s limit (in the app, that search
would have run as words only).

## 7. Launch day: turn indexing on

Before launch every page says `<meta name="robots" content="noindex, nofollow">`. On launch day, after
the domain is live and protection is off (`docs/launch-checklist.md`):

1. Vercel → Settings → Environment Variables: add `SITE_INDEXABLE` = `1` for **Production** only.
   Previews keep the default, so no preview URL is ever indexed.
2. Redeploy production. The variable is read when a page renders, and `/about` and `/eval` render
   at build time: without a new deployment they keep the old value.
3. Check each page's `robots` line:

   ```sh
   for p in / /about /eval '/search?q=test' /match; do
     printf '%-16s ' "$p"; curl -s "https://<domain>$p" | grep -o '<meta name="robots"[^>]*>'
   done
   ```

   Expected: `/`, `/about`, `/eval` say `index, follow`; `/search?q=test` and `/match` say
   `noindex, nofollow`.

To take it back, delete the variable and redeploy.
