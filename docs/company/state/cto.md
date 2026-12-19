# CTO state (2026-12-19 late: PR 160 + PR 5o merged, server bench done)

## In flight
- **#159 search probe**: PR 11e (#160) merged, deployed to the server. `search-alarm` workflow is
  **disabled** until #118's secrets exist (else it fails and e-mails 12×/day). On #118 "done":
  `gh workflow enable search-alarm.yml`, forced run with max_ms=0, then a normal run; that is the
  probe's first real call (I can't call it: the health secret is only on the server, and `ssh server` has
  no docker access outside `deploy-server.sh`). Follow-up: the probe always uses one stored chunk.
- **#68 plain-words search** (in-progress), blocked by wait issue #156 (CPO's two questions on #68).
  Close #156 when the CPO answers. Item 1 (freshness) blocked by #118.
- `needs-acceptance` (CPO): #141, #139, #140, #70, #124, #159. #135 blocked by #118; crawl run 11's
  row still says `running`, clean it when the crawler comes back.
- Closed this cycle with server measurements: #121 (CV text p95 1.36 s), #130 (geo p95 812 ms), #161,
  #143 (bench line), #158 (swappiness 1).
- Follow-ups (not filed): `location-line.ts` and `note.ts` both select matched location tags; copies
  cards get no "also" line; search-bench guard follows static imports only and ignores dockerignore
  order; constants duplicated between server.ts and scripts/alarm (5 s, 30/35 s, `probe=search`).
  Flaky DB tests on a shared Postgres: `prewarm.test.ts`, a `search.test.ts` case,
  `eval/snapshot.test.ts`, plus one unnamed flake in 5o's full run.

## Waiting on Rúben (ceo-decision issues, linked as GitHub blockers)
- #118 crawler-up + alarm secrets -> blocks #67, #135, #68 item 1, and the search alarm.
- #117 labels (71 cards) -> blocks #72.
- #158 asked for reboot persistence of swappiness (DSM boot task); not done yet, issue closed.
  server at close: swappiness 1, Postgres shmem 1.87 GB resident, swap used 2.2 GB.

## Ops
[line removed before the repo went public]
  db-up|migrate|restore|counts|ps|logs <svc>|stats|down|tenants-sync|crawl-full|embed-full|
  run-logs|run-stop|embed-dry|runs|size|bench. Filter output: it prints hosts.
- Deploy: `git archive origin/main | ssh server 'tar -x -C /srv/jobs-rag'`, then
  `migrate` if needed, then `down` + `up`. Main deployed at b07bc7f on 2026-12-19.
- Bench: `deploy-server.sh bench` (~140 lines, ~3 min, ~670 Voyage tokens). Keep summary lines only.
- Deployed app checks: Vercel MCP `web_fetch_vercel_url`. Vercel CLI: `export ASDF_NODEJS_VERSION=23.10.0`.

## Remember
- Voyage: ~62.8M of 200M used; stop at 150M. `pnpm embed` needs `VOYAGE_TOKEN_CEILING`.
- Local DB: a Homebrew Postgres 17 stand-in on 55432 (`/tmp/jrpg`) was left running by an earlier
  cycle; this cycle used it for tests and did not start it. Stop it (`pg_ctl -D /tmp/jrpg stop`)
  when no engineer needs it. Don't load the fixture corpus unless a brief needs a local search run.
- Plan numbering: next free: 5p, 7f, 10o, 11f; check `docs/lessons/` before naming a PR.
- Nothing buildable until the CEO answers #118/#117 or the CPO answers #68 (#156).
- Review cheaply: `--stat`, 🔴 files only, break-it on the guard; reviewer subagents on sonnet.
- `gh pr merge --delete-branch` fails from a detached worktree: merge without it, delete the branch by push.
