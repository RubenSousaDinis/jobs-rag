# Self-hosted: corpus database and search service

The corpus database (Postgres 17 + pgvector) and the search service (`pnpm service`), on the
self-hosted machine. The Vercel app reaches the service over HTTPS through a tunnel that runs on the
host and points at `127.0.0.1:${SEARCH_SERVICE_PUBLISH_PORT}`. The database publishes no port.
Design: `docs/spec.md` §14.

## Start it

From this folder (`deploy/self-hosted/`):

```sh
cp .env.example .env    # then fill in every required value; see the comments in it
docker compose up -d db
# Now the image. On the server: pull one and name it in .env ("Deploy a new version", steps 1, 3, 4).
# On any other machine: `docker compose build service`, which makes jobs-rag-search:local.
docker image inspect $(docker compose config --images) >/dev/null && \
docker compose run --rm service pnpm db:migrate \
  && docker compose up -d --no-build service
```

Check it from the host:

```sh
curl -s http://127.0.0.1:$SEARCH_SERVICE_PUBLISH_PORT/v1/health    # no secret needed: {"database":"ok"}
```

The whole deployment, both sides, in order (variables, restoring a dump, migrations, the checks
after): `deploy/README.md`.

## Deploy a new version

GitHub builds the image, tests it and publishes it as
`ghcr.io/rubensousadinis/jobs-rag-search:<commit SHA>` (`.github/workflows/image.yml`, PR 1j). **Never
build on the server**: two uncached builds there took Docker down. Two compose commands build without
being asked when the image isn't on the disk: `up` without `--no-build`, and `run`, which has no such
option and gives what it builds the published name. So the commands below check the disk first and
stop there if something is missing.

The package should be public, so that a pull needs no login. Check it once, after the first
publication: a pull that says `denied` or `unauthorized` means it is private, or not published at all.

**1. Find the SHA.** Not every commit on `main` has an image: only a push that touches one of the
workflow's `paths:` gets one (the image's inputs, their tests, the workflow's own files). From any
machine with `gh`:

```sh
gh run list -R RubenSousaDinis/jobs-rag -w image.yml -b main -e push -L 5 --json headSha,status,conclusion,displayTitle \
  -t '{{range .}}{{.headSha}} {{.status}} {{.conclusion}}  {{.displayTitle}}{{"\n"}}{{end}}'
```

Read the first line:

- `completed success`: deploy that SHA. Commits after it changed nothing in the image.
- not completed: wait for it.
- `completed failure`: its image did not pass or was not published. Read the run. If GitHub or the
  registry was at fault, `gh run rerun <run id>`; if the commit is, fix it with a new one. The next line
  that says `completed success` is the newest version you can deploy meanwhile, without that commit.

Always deploy a SHA, not the `main` tag: `main` moves, so it can't tell you what is running or take
you back.

**2. The first time only: keep what runs now.** It is a local build named `jobs-rag-search:local`,
which no registry has. From this folder, on the server, before anything else:

```sh
git rev-parse HEAD          # write it down: the commit compose.yaml is at now
docker inspect -f '{{.Name}} {{.Image}} {{json .Config.Cmd}}' $(docker compose --profile schedule ps -aq service crawler)
docker tag "$(docker inspect -f '{{.Image}}' "$(docker compose ps -aq service)")" jobs-rag-search:before-github
```

Write down the second command's output too. If the crawler's image differs from the service's, tag
the crawler's as well: `docker tag <its image> jobs-rag-search:before-github-crawler`.

**3. Pull it.** From this folder, on the server:

```sh
SHA=<the full SHA>
IMAGE="ghcr.io/rubensousadinis/jobs-rag-search:$SHA"
git rev-parse HEAD                  # the commit you come from, for the way back
touch ../../.hold-ensure-up         # the watchdog waits ("Maintenance" below)
docker pull "$IMAGE" && docker image inspect -f 'on the disk: {{.Id}}' "$IMAGE" \
  && git fetch origin && git checkout "$SHA"        # compose.yaml from the same commit
```

If the folder on the server is a copy without `.git`, the two `git` parts can't run there. Leave out
`git rev-parse` and everything from `&& git fetch`, and once the pull has worked copy that commit's
files over from a checkout (`git archive "$SHA"`). The same goes for `git checkout` in the way back,
so write down which SHA the folder holds.

**No `on the disk:` line, or an error after it: stop here**, `rm ../../.hold-ensure-up`, and nothing has
changed.

**4. Name it in `.env`**, and keep the line it replaces as a comment, for the way back:

```sh
# SEARCH_SERVICE_IMAGE=ghcr.io/rubensousadinis/jobs-rag-search:<the previous SHA>
SEARCH_SERVICE_IMAGE=ghcr.io/rubensousadinis/jobs-rag-search:<the new SHA>
```

It has to be in `.env`, not in front of one command. Every later `docker compose up` or `run`, and
the watchdog, read `.env`; without the line there, the next `up` goes back to the old image.

**5. Migrate and restart.** Each command runs only if the one before it worked:

```sh
docker compose config --images service | grep ":$SHA\$" \
  && docker image inspect $(docker compose --profile schedule config --images) >/dev/null && \
docker compose run --rm service pnpm db:migrate \
  && docker compose up -d --no-build service && echo started
```

Nothing printed at all means `.env` doesn't name the new SHA. Only after `started`, finish:

```sh
docker compose --profile schedule up -d --no-build crawler    # only if the daily crawl is on
curl -s http://127.0.0.1:$SEARCH_SERVICE_PUBLISH_PORT/v1/health    # until it says {"database":"ok"}
rm ../../.hold-ensure-up                                      # last, once it does
```

### Go back to the previous version

Same order: the image on the disk first, `.env` after. `SHA` is the previous one:

```sh
SHA=<the previous SHA>
IMAGE="ghcr.io/rubensousadinis/jobs-rag-search:$SHA"
touch ../../.hold-ensure-up
{ docker image inspect "$IMAGE" >/dev/null 2>&1 || docker pull "$IMAGE"; } \
  && git checkout "$SHA" && echo "ready: now swap the two lines in .env"
```

After `ready`, swap the two lines in `.env`. Then:

```sh
docker compose config --images service | grep ":$SHA\$" \
  && docker image inspect $(docker compose --profile schedule config --images) >/dev/null \
  && docker compose up -d --no-build service && echo started
```

Only after `started`, finish with the same three commands as in step 5.

**Back from the first deploy.** The previous version is the local build of step 2, and it needs its
own `compose.yaml`. The old file ignores `SEARCH_SERVICE_IMAGE` and starts `jobs-rag-search:local`. Its
crawler command matters: an image built before PR 1i has `tsx` as a global command only, so today's
`node --import tsx` can't start there. If step 2 printed `["tsx","scripts/crawl-daily.ts"]` for the
crawler, use `076ad1a31f529e3dc091a152f3bb62af881b4ad5`, the last commit with that command. Otherwise use
the commit you wrote down.

```sh
OLD=<that commit>
touch ../../.hold-ensure-up
docker tag jobs-rag-search:before-github jobs-rag-search:local && git checkout "$OLD" \
  && docker compose up -d --no-build service && echo started
```

Only after `started`, finish with the same three commands as in step 5. If step 2 made a
`before-github-crawler` tag, run `docker tag jobs-rag-search:before-github-crawler jobs-rag-search:local`
before the crawler's `up`.

Comment out `SEARCH_SERVICE_IMAGE` in `.env` too, so that a newer `compose.yaml` doesn't pick it up.

**The database does not go back.** There are no down migrations, and going back doesn't run
`db:migrate`. Most migrations here add a table, a column or an index, and older code doesn't notice. Not
all: `0004` dropped the vector index, cut every stored vector from 512 to 256 dimensions and built the
index again, so code from before it can't search or embed, and the 512 values are gone. `0006` added a
column and rewrote `chunks` to fill it, which older code can live with. So before going back past a
migration, read its file in `drizzle/`: if it changed or removed something the older code uses, fix
forward instead.

Keep the previous image, and `before-github` for as long as it is your way back. Never remove the one
`.env` names: the next `docker compose run` would build it.

## Memory

The database container has a hard memory limit, swap included, and Postgres is sized inside it
(`compose.yaml` explains each setting). The defaults fit a machine that gives the database about
2.5 GB: limit 2 GB, `shared_buffers` 512MB, `maintenance_work_mem` 512MB (one HNSW build), one
parallel maintenance worker, `work_mem` 16MB. Change them together in `.env` (`DB_MEMORY_LIMIT`,
`DB_SHARED_BUFFERS`, `DB_EFFECTIVE_CACHE_SIZE`, `DB_MAINTENANCE_WORK_MEM`,
`DB_MAX_PARALLEL_MAINTENANCE_WORKERS`, `DB_WORK_MEM`, `DB_SHM_SIZE`). The service and the batch
commands share `SERVICE_MEMORY_LIMIT` (768 MB by default).

## Warm indexes (PR 1d, 1e, 1h)

The disks are spinning (~10 ms a random read). The HNSW index `chunks_embedding_hnsw_idx` is 577 MB
and the full-text index `chunks_tsv_idx` 131 MB (2026-12-18); a vector search touches ~800-1,400
index pages, so a cold one took 8-9 s, past the service's 4 s deadline, and warming them by
searching would take ~74k random reads (~12 min) of failed searches. Three things keep them in
`shared_buffers` instead:

- **The service warms on boot.** Once listening, it runs `pg_prewarm` in the background on
  everything a search reads (PR 1e): the heaps of `chunks`, `jobs`, `term_stats` and
  `corpus_stats` and every index on them, found in the catalog, into `shared_buffers` in priority
  order (HNSW, full-text, jobs, term statistics, chunk heap, other indexes), stopping at the first
  one that would pass `shared_buffers`. Then it reads the chunk text's TOAST relation into the OS
  page cache, best-effort. One log line: `prewarm: <pages> pages (<MB> MB) into shared buffers,
  <n> were not there, chunk text <pages> pages (<MB> MB) into the OS cache in <ms> ms, total <ms> ms;
  skipped ...; <relation> <pages>p <ms>ms <n> read, ...`, or `prewarm failed: <code>; ...` (42883:
  the extension is missing, run `pnpm db:migrate`).
  Anything after "skipped past" did not fit: raise `DB_SHARED_BUFFERS`. Health and searches answer
  meanwhile; it never stops the service.
- **It warms again every 10 minutes** (PR 1h), counted from the end of the last run, on a database
  connection of its own. `SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS` in `.env` changes it (whole
  seconds, up to 86400; default 600; 0 warms on boot only); then
  `docker compose up -d --no-build service`. Each run logs the same line, which says what had gone cold since the last one:
  - `<n> read` after a relation: that many of its pages had left `shared_buffers`. Absent: none had.
  - its milliseconds: a few when the OS still had those pages, many when they came from the disk (or
    when the read waited for a lock, for example a migration's).
  - `chunk text ... in <ms> ms`: this read always goes past `shared_buffers`, so the time is the only
    sign. Slow on every run means the OS cache can't hold it.
  - `skipped past`: never loaded, so always read on demand.
- **Successful health checks are not logged** (PR 1h): one every 30 seconds pushed the search timings
  out of the last lines of the log. Failed ones are.
- **The database reloads its cache after a restart.** `compose.yaml` preloads `pg_prewarm` with
  `autoprewarm` on: Postgres saves the list of cached pages every 5 minutes and reads them back at
  start. Changing those settings needs `docker compose up -d db` (a restart).

`shared_buffers` must be larger than both indexes together (708 MB), or the warm-up evicts its own
pages. The extension comes from migration `0002_pg_prewarm`.

## Deploy order

The service and the Vercel app deploy separately, and the app parses the service's answer with
`searchResultSchema` (`src/lib/rag/search-schema.ts`), which drops keys it doesn't know. So:

- **Deploy the service first.** A new field, or a new value in a closed list, is optional in the
  app's schema until both sides are out.
- Removing or renaming a field: the app first (stop reading it), then the service.

## The batch commands

The same image runs them, against the same database. `run` builds the image when it isn't on the disk,
so on the server check first: `docker image inspect $(docker compose config --images) >/dev/null` must
print nothing.

```sh
docker compose run --rm service pnpm tenants:sync
docker compose run --rm service pnpm crawl --limit 20 --no-embed
docker compose run --rm service pnpm embed --dry-run
```

A real `pnpm embed` spends free Voyage tokens and needs `--max-tokens N`; see the project's
CLAUDE.md (Money) before running one.

**The token ceiling (PR 11a).** Any run that would embed (`pnpm embed --max-tokens N`, or
`pnpm crawl --max-tokens N` with `VOYAGE_API_KEY` set) also needs `VOYAGE_TOKEN_CEILING` in `.env`.
It is the most Voyage tokens all runs recorded in this database may total. The run reads
`sum(crawl_runs.embed_tokens)` and lowers its cap to what is left. When nothing is left, `pnpm embed`
refuses, and the crawl still runs (jobs, updates, deletions), writes new chunks without a vector,
and marks its row `ceiling_reached`.

**That sum is a lower bound of what the Voyage account spent.** Query embeddings (the search
service, `pnpm search`, `pnpm eval`) and runs on other databases are not in it. So set the ceiling
from the team's running total in `docs/company/factory-log.md`: 150 M, minus what was spent outside this
database, minus room for query embeddings (up to ~0.6 M tokens a day at the search limit with short
queries, more with long ones; lesson 09). To see what this database has recorded:

```sh
docker compose run --rm service pnpm embed --dry-run    # prints "tokens recorded by all runs"
```

## The daily crawl and its alarm (PR 11b)

The `crawler` service runs `pnpm crawl` every day at 03:17 UTC, next to the database
(`scripts/crawl-daily.ts`). If the last crawl started more than 24 h ago when it starts, or was
interrupted (the machine or the container stopped mid-crawl), it crawls at once. The day's crawl may
always start once; any other start needs fewer than 3 crawls in the last 24 h, so one that dies every
time can't loop: at most 4 in any 24 h, each under `CRAWL_DAILY_MAX_TOKENS`. Crawls by hand count
towards the 3 but aren't stopped. A crawl by hand of under half of the boards (`--boards`, `--limit`)
doesn't count as the day's crawl, nor as an `ok` one for the alarm. If another crawl or
a `pnpm embed` holds the lock, it tries again every 15 minutes for up to 6 hours, then skips the day
and says so in one log line. It is off until you turn it on.

**Before turning it on**, in `.env`:

- `CRAWL_DAILY_MAX_TOKENS`: the most tokens one daily crawl may spend. Required.
- `VOYAGE_TOKEN_CEILING`: required when `VOYAGE_API_KEY` is set ("The token ceiling" above).
- `SERVICE_HEALTH_SECRET`: `openssl rand -hex 32`, a different value from `SEARCH_SERVICE_SECRET`.
  Then restart the service so it reads it: `docker compose up -d --no-build service`.

The crawler container gets only `DATABASE_URL`, `VOYAGE_API_KEY`, `VOYAGE_TOKEN_CEILING` and
`CRAWL_DAILY_MAX_TOKENS`, nothing else from `.env`.

**Turn it on, check it, turn it off** (from this folder):

```sh
docker compose --profile schedule up -d --no-build crawler    # restarts with Docker from now on
docker compose logs --tail 20 crawler               # "next crawl at ..." or a catch-up crawl starting
docker compose stop crawler                         # before a long `pnpm embed`; `start crawler` after
```

A missing setting shows as one line in the logs and the container restarting; fix `.env`, then
`docker compose --profile schedule up -d --no-build crawler` again.

**See the last runs:**

```sh
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "
  select id, coalesce(kind, case when tenants = 0 then '"'"'embed'"'"' else '"'"'crawl'"'"' end) as kind, status,
         started_at, finished_at, tenants, jobs_added, jobs_updated, jobs_deleted, embed_tokens, ceiling_reached
  from crawl_runs order by id desc limit 10"'
```

**The alarm** is `.github/workflows/crawl-alarm.yml`. It is set for 07:41 and 19:41 UTC (GitHub
can start it hours late) and fails, so GitHub e-mails you, when the last crawl is more than 36 h old,
ended `failed` or `aborted`, was cut short and not run again, or reached the token ceiling, when no
crawl has ended `ok` for 36 h, or when the service doesn't answer. It needs two repository secrets (GitHub → the
repository → Settings → Secrets and variables → Actions):

- `CRAWL_ALARM_URL`: `https://<service-hostname>`, the same base as the app's `SEARCH_SERVICE_URL`.
- `CRAWL_ALARM_SECRET`: the value of `SERVICE_HEALTH_SECRET`.

Prove once that it fires and that the e-mail arrives. The workflow must be on the default branch:

```sh
gh workflow run crawl-alarm.yml -f max_age_hours=0   # 0 forces a failure: "ALARM: forced check (MAX_AGE_HOURS=0)"
gh run list --workflow crawl-alarm.yml --limit 1     # a failed run, and an e-mail about it
gh workflow run crawl-alarm.yml                      # the normal check: passes after a good crawl
```

Each run is billed as 1 minute. Twice a day comes to about 60 of the 2,000 free minutes a month.

**The search alarm** is `.github/workflows/search-alarm.yml` (PR 11e, #159). Every 2 hours it asks
`/v1/health?probe=search`, which times one real retrieval on the corpus (the vector and text queries
a search runs, with a stored chunk vector as the query: no Voyage or LLM call). It fails, so GitHub
e-mails you, when two asks 35 s apart are both slower than 1000 ms, timed out, failed, or got no
answer. It turns on with the **same two secrets** as the crawl alarm above (#118): nothing new to add.
Prove it once the same way:

```sh
gh workflow run search-alarm.yml -f max_ms=0   # 0 forces a failure at both asks: "ALARM: first ask: forced check (MAX_MS=0)"
gh workflow run search-alarm.yml               # the normal check: "ok: search took <n> ms (limit 1000 ms)"
```

By hand, from anywhere the service is reachable: `curl -H "Authorization: Bearer $SERVICE_HEALTH_SECRET"
"https://<service-hostname>/v1/health?probe=search"`. The service runs at most one probe per 30 s;
inside that window it answers the last result with its age (`ageMs`). About 360 minutes a month.

## Watchdog: ensure-up (PR 5u)

`restart: unless-stopped` did not bring the stack back after the Docker daemon itself restarted
(#204: down 19 h and 12 h). `ensure-up.sh` runs every 5 minutes and, when the daemon is up, runs
`docker compose up -d --no-build --no-recreate` for the core services that aren't running, then the
same for the crawler (profile `schedule`). It never builds, pulls, migrates, stops or removes
anything. When everything is running it writes nothing.

**Install once, as root.** It runs as root, so run a root-owned copy, not the file in this
user-writable folder. **After every change to the script, run this again**: a `git pull` doesn't
update the installed copy.

```sh
sudo install -o root -g root -m 755 deploy/self-hosted/ensure-up.sh /usr/local/sbin/jobs-rag-ensure-up.sh
```

Then, in the host's task scheduler, a task **as root, every 5 minutes**:

```sh
ENSURE_UP_SERVICES="db service" /usr/local/sbin/jobs-rag-ensure-up.sh /path/to/the/repo
```

- The argument is the repo root (or set `JOBS_RAG_DIR`); compose runs from
  `<repo>/deploy/self-hosted`, so it reads the same `compose.yaml` and `.env` as a deploy.
- `ENSURE_UP_SERVICES`: the core services to keep up. Services the host adds outside this repo go
  in this list too, e.g. `"db service tunnel"` when a `tunnel` service comes from an extra compose
  file listed in `COMPOSE_FILE`.
- **The compose files and project name must match the deploy's exactly.** If the deploy uses
  `COMPOSE_FILE` or `COMPOSE_PROJECT_NAME`, set the same values on the task; they pass straight
  through. With a different project, `up` creates a second stack with a new, empty database volume.
- `ENSURE_UP_SCHEDULED=""` leaves the crawler alone (default `crawler`).
- **The task's `PATH` can differ from your shell's.** The script looks for `docker` on the `PATH`,
  then at `/usr/local/bin/docker`. If it is anywhere else, set `DOCKER=/full/path/to/docker` on the
  task.

**Verify the install in two steps.** First by hand, as root, with the task's variables (this also
proves the host's Compose supports `ps --status running --services`):

```sh
cd /path/to/the/repo/deploy/self-hosted
docker compose stop service
docker compose --profile schedule ps --status running --services   # must not list service
/usr/local/sbin/jobs-rag-ensure-up.sh /path/to/the/repo; echo "exit=$?"   # exit=0
tail -n 1 ../../../ensure-up.log         # "... down: service; up core exit=0; up crawler exit=0"
docker compose ps service                # running again; then the /v1/health check from "Start it"
```

Then through the scheduler, because a run by hand uses your shell's `PATH`, not the task's:

```sh
docker compose stop service
# wait until the scheduler has fired (up to 5 minutes); don't run the script yourself
tail -n 1 ../../../ensure-up.log         # a new line: "... down: service; up core exit=0; up crawler exit=0"
```

An unchanged log is not a pass here. The task may not have run, or it ran with a wrong repo path, or
it couldn't write the log. Check the task's command and its output in the scheduler: a repo path that
doesn't exist and a log it can't write are printed there. A wrong path that does exist gets its own
`ensure-up.log`, beside that folder.

If the log says `error: compose ps exit=N (...)`, the host's Compose is too old for `--status`: the
watchdog starts nothing until that is fixed.

**Maintenance: the hold file.** Before a `down`, a restore or a migration, stop the watchdog from
fighting you, and remove the file afterwards:

```sh
touch /path/to/the/repo/.hold-ensure-up     # git-ignored
# ... docker compose down / restore / migrate ...
rm /path/to/the/repo/.hold-ensure-up
```

**The log** is `ensure-up.log` beside the repo folder (or `ENSURE_UP_LOG`), last 500 lines, one
line per action, UTC:

```text
2026-12-21T10:05:01Z down: db service crawler; up core exit=0; up crawler exit=0
2026-12-21T10:10:01Z skip: daemon not ready: docker info exit=1 (ERROR: Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?)
2026-12-21T10:15:01Z skip: daemon not ready: docker info timed out after 20s, exit=124
2026-12-21T10:20:01Z down: service; up core exit=1 (Error response from daemon: ...); up crawler exit=0
2026-12-21T10:25:01Z error: docker not found on PATH=/usr/bin:/bin
2026-12-21T10:30:01Z error: can't run DOCKER=/opt/docker, exit=127 (timeout: failed to run command ...)
```

`skip: daemon not ready` means `docker` ran but got no healthy answer, and the script exits 0. The
daemon may be down or slow, but a wrong Docker context or missing permission on its socket lands here
too: read the reason in the brackets, docker's `ERROR:` line if it printed one. The two `docker` errors are about the task's setup: nothing was checked or started, and the script exits 1.
Fix the task's `PATH` or `DOCKER`. An older busybox `timeout` gives `exit=143` instead of 124.

`exit=` other than 0 means `up` failed (the script exits 1 so the scheduler can flag it); the
brackets hold the last line it wrote to stderr. Run the same `docker compose up -d --no-build` by hand for the
rest. Also logged: `skip: hold file`, `skip: lock held`
(an earlier run is still busy; one `up` may take up to 15 min), `error: compose ps`. If the log is
a symlink it is not written to.

## What it is not

- Not the tunnel: that is set up on the host, outside this repository.
- Nothing in this folder may name or locate the machine; values live in the untracked `.env` only.
