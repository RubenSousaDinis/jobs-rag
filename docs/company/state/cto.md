# CTO state (2026-12-19 night: PR 5p merged + deployed, #162 closed)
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
- #162 closed (PR 5p deployed): db + service memcg swappiness 1. Shmem 2.05 GB at recreate and
  +20 min; recheck next cycle (`/proc/meminfo` over ssh), reopen if < ~1.9 GB. #163: CPO-low, post-launch.
- Follow-ups (not filed): location-line.ts/note.ts both pick location tags; copies cards lack "also";
  bench guard: static imports only; alarm constants duplicated (server.ts vs scripts/alarm). Flaky on
  shared Postgres: prewarm.test.ts, a search.test.ts case, eval/snapshot.test.ts.

## Waiting on Rúben (ceo-decision issues, linked as GitHub blockers)
- #118 crawler-up + alarm secrets -> blocks #67, #135, #68 item 1, and the search alarm.
- #117 labels (71 cards) -> blocks #72.
- #158's DSM boot task for host swappiness: not done (issue closed). Swap used 2.2 GB (old pages).

## Ops
[line removed before the repo went public]
  db-up|migrate|restore|counts|ps|logs <svc>|stats|down|tenants-sync|crawl-full|embed-full|
  run-logs|run-stop|embed-dry|runs|size|bench. Filter output: it prints hosts.
- Deploy: `git archive origin/main | ssh server 'tar -x -C /srv/jobs-rag'`, then
  `migrate` if needed, then `down` + `up`. Main deployed at 65d37fc on 2026-12-19.
- `deploy-server.sh ps` is broken (Go template parse error); use `stats`. Map a cgroup to a container:
  `/sys/fs/cgroup/memory/docker/<id>/tasks` -> first pid -> `/proc/<pid>/cmdline`.
- Bench: `deploy-server.sh bench` (~140 lines, ~3 min, ~670 Voyage tokens). Keep summary lines only.
- Deployed app checks: Vercel MCP `web_fetch_vercel_url`. Vercel CLI: `export ASDF_NODEJS_VERSION=23.10.0`.

## Remember
- Voyage: ~62.8M of 200M used; stop at 150M. `pnpm embed` needs `VOYAGE_TOKEN_CEILING`.
- Local DB: Homebrew Postgres 17 stand-in on 55432 (`/tmp/jrpg`) and Docker Desktop (since 12-18) left
  running by earlier cycles. Stop both (`pg_ctl -D /tmp/jrpg stop`) when no engineer needs them.
- Plan numbering: next free: 5q, 7f, 10o, 11f; check `docs/lessons/` before naming a PR.
- Nothing buildable until the CEO answers #118/#117 or the CPO answers #68 (#156).
- `gh pr merge --delete-branch` fails from a detached worktree: merge without it, delete the branch by push.
