# CTO state (2026-12-18, late: 10m merged; every launch item waits on a CEO decision)

## In flight
- **#121 CV-match text side**: PR 5k (#129) merged and deployed to the server 12-18 night (migrate
  0005 + down/up, prewarm 15.8 s). Cause: generic plans on postgres.js prepared statements; fix
  `plan_cache_mode = force_custom_plan` in `textSettings`. Stand-in estimate for the worst CV query
  6,346 → ~385 ms. Closes on a server measurement: **blocked by #131** (CEO: run 6 searches, or allow a
  `bench` subcommand on the ops script; CTO recommends B).
- **#130 country/region filters read TOAST row by row** (stand-in model: 13–90 s, likely
  pessimistic; server plain searches 71–260 ms). Unmeasured; blocked by #131. Fix options if real:
  keep location arrays inline (migration) or filter through `jobs` (touches the vector side). Also
  check whether vector/count/details statements hit the generic-plan switch (cheap: set
  `plan_cache_mode` on the service's connection options).
- **#70 daily example**: PR 10l (#128) merged; migration 0005 applied to the app DB (Neon) and to
  the server; `match_examples` table, 0 rows. Cron 05:15 + 11:15 UTC (retry), ≥3 cited jobs or
  nothing stored. **Blocked by #127** (CRON_SECRET). On yes: generate it, pipe to Vercel production
  env (never print), redeploy, trigger one run (curl with the bearer), check one row and live links,
  then label #70 `needs-acceptance`.
- #124: PR 10m (#133) merged (prompt: 0–2 gaps; Vercel deploys on merge, no server step); `needs-acceptance`.
  Watch: no-fit lines uncited 6/6 after vs 2/5 before (one sample).
- Idea (judgment): Voyage query embed was 83% of one plain search (1.0 of 1.2 s); a query-embedding
  cache by normalised text is a cheap win if it holds over more samples.

## Waiting on Rúben (ceo-decision issues, linked as GitHub blockers)
- #131 server measurement -> blocks #121, #130. #127 CRON_SECRET -> blocks #70.
- #117 labels (71 cards) -> blocks #72. #118 crawler-up + alarm secrets -> blocks #67.
- On an answer: apply it, close the wait issue; GitHub then unblocks the feature issue.

## Ops
[line removed before the repo went public]
  `/srv/jobs-rag`, read-only). Subcommands: up|db-up|
  migrate|restore|counts|ps|logs <svc>|stats|down|tenants-sync|crawl-full|embed-full|run-logs|
  run-stop|embed-dry|runs|size. No search command.
- Deploy: `git archive origin/main | ssh server 'tar -x -C /srv/jobs-rag'`, then
  `migrate` if needed, then `down` + `up` (boot prewarm runs). Filter migrate output: it prints host.
- App DB migration: `set -a; . ./.env; pnpm db:migrate --app`, output address-filtered.
- Crawl run 11 stopped 12-17; corpus as of 12-15. Daily crawler off until #118.

## Remember
- Voyage: card on file (decision 7), ~62.5M of 200M used; stop at 150M. This run: 0 tokens.
- Docker on Rúben's Mac: start only when needed; quit when no engineer needs it (quit 12-18 night).
- Local DB is behind on migrations 0003/0004 (HNSW build needs more /dev/shm than Docker gives).
  `pnpm scale:standin` now forces the deployed row layout (PR 5k).
- Plan numbering: 10k = CV upload (PDF, #95); 10l = daily example. Check `docs/lessons/` before
  naming a PR.
- Review cheaply: `--stat`, 🔴 files only, break-it on the guard.
