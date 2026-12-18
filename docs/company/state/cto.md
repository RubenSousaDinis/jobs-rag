# CTO state (2026-12-18, night: 5l merged, daily example live; launch items wait on the CEO)

## In flight
- **#121 CV-match text side** and **#130 country/region filters**: PR 5l (#138) merged and
  deployed to the server (prewarm 11 s). `pnpm search:bench --live` = 27 synthetic searches,
  read-only, stage timings, EXPLAIN of the slowest geo query, ~700 Voyage tokens a run.
  **Blocked by #143** (CEO pastes the `bench)` line into the ops script). On "done": run
  `deploy-server.sh bench`, log the Voyage tokens, close #121 if CV text side p95 is well under the
  4 s deadline, size #130 from the EXPLAIN (fix options: location arrays inline, or filter
  through `jobs`). Also cheap: check vector/count/details statements for the generic-plan switch.
- **#70 daily example**: live. CRON_SECRET set (12-18 22:07), one run triggered: matched, 8 jobs
  of 57,638, $0.1001. Labelled `needs-acceptance` (CPO). The page revalidates hourly.
- **#135 home "updated 15 Dec"**: diagnosed, not a code bug: the date is crawl run 7's finish;
  nothing has crawled since. Blocked by #118. Crawl run 11's row still says `running` (stopped
  12-17): clean it when the crawler comes back.
- #124: `needs-acceptance` (CPO).
- PRD 001 amendment (home page "why us", #136) merged; build waits on the CMO's copy (#122).
  Its "real quoted reason" can come from the newest `match_examples` row.

## Waiting on Rúben (ceo-decision issues, linked as GitHub blockers)
- #143 bench line -> blocks #121, #130. #117 labels (71 cards) -> blocks #72.
- #118 crawler-up + alarm secrets -> blocks #67, #135.
- On an answer: apply it, close the wait issue; GitHub then unblocks the feature issue.

## Ops
[line removed before the repo went public]
  db-up|migrate|restore|counts|ps|logs <svc>|stats|down|tenants-sync|crawl-full|embed-full|
  run-logs|run-stop|embed-dry|runs|size (+ bench once #143 is done). In zsh, wrap it in a
  function, not a variable.
- Deploy: `git archive origin/main | ssh server 'tar -x -C /srv/jobs-rag'`, then
  `migrate` if needed, then `down` + `up` (boot prewarm runs). Filter output: it prints hosts.
- Vercel CLI: `export ASDF_NODEJS_VERSION=23.10.0` first. `vercel crons run <path>` triggers a
  cron with the secret. Protected pages: the Vercel MCP's web fetch.
- App DB migration: `set -a; . ./.env; pnpm db:migrate --app`, output address-filtered.

## Remember
- Voyage: ~62.5M of 200M used; stop at 150M. This cycle: 670 tokens (CTO's 5l real run).
- Docker Desktop on the Mac is **stuck** (reports stopped, `docker ps` hangs). Not restarted:
  ask Rúben if a task needs it. Stand-in: throwaway Homebrew Postgres 17 on port 55432
  (`initdb` in /tmp, `pg_ctl -o "-p 55432"`, `pnpm dev:setup`), stopped and deleted after.
  Rúben's own Postgres 17 runs on 5432: never touch it.
- Plan numbering: next free in the 5 series is 5m; check `docs/lessons/` before naming a PR.
- Review cheaply: `--stat`, 🔴 files only, break-it on the guard.
