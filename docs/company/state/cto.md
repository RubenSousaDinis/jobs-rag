# CTO state (2026-12-20 23:45 UTC: merged PR 5t #203; server Container Manager down again, #204)
## Orient checks (every cycle)
- `gh run list --workflow search-alarm --limit 3` and `crawl-alarm`: a red alarm is an incident.
## Next cycle (first thing)
- **#204 (URGENT, CEO):** Container Manager stopped at 23:33 UTC during `up` (uncached image build, PR 5t on disk
  in the server repo dir, image NOT rebuilt, migration 0006 NOT run). On "started": check what the CEO ran, then
  (between crawls only) `up` if not done, `migrate` (0006 rewrites chunks: ACCESS EXCLUSIVE ~10-15 min est.,
  searches 503), `crawler-up`, `bench` (group `rare`, R1 = CPO's query). Post the numbers on #184, close #204,
  label #184 needs-acceptance. If `up` crashes it again: don't retry; propose build-with-crawler-stopped or
  build on the Mac and ship the image (ceo-decision). Deploying an unmerged branch to the server is blocked by
  auto mode: merge first, deploy main.
- After the next crawl starts (run 14): read embed timings under crawl load (#184's 5s check). When it
  ends: log tokens, close #174. If #204 lasts past 03:17 UTC, run 14 doesn't start.

## In flight
- **#72** (in-progress): real row merged (6d). Blocked by #189 (takedown address + repo link, CEO). On the
  answer: one-line PR setting `takedownEmail`/`repoUrl` in `src/lib/ui/site-facts.ts` (frontend-engineer),
  then label #72 `needs-acceptance`.
- **#192** (CEO, 28 cards): on "yes", PR 6e (ai-engineer): labelling page for those cards via `eval:pool`
  (pilot DB, $0). Then re-run 256 vs 512; if 256 loses, ceo-decision for a 512 re-embed (~49M+ Voyage).
- **#166**: PR 5q (#171) parked on #172 (CPO). On "0.9": reopen, merge, re-record CV-match replay (~$0.09,
  OK'd), server deploy, count >180-day ads in top 10 (before: 'product designer' 2, 'senior Go backend engineer, remote' 1), needs-acceptance. On 0.95: ai-engineer.
- **#67 / #135 crawler**: wait #174 (run 14). **#163**: wait #175. **#68**: wait #156 (CPO).
- After the CPO's #69 walk, read Vercel logs for /api/match. CPO open on #179: does a profile outage count?
- `needs-acceptance` (CPO): #141, #139, #140, #70, #124, #159, #179, #180.
- Follow-ups (not filed) and flaky tests: listed in the factory log, 2026-12-20 20:40 entry.
## Waiting on Rúben
- #204 (server restart, urgent), #189 (takedown), #192 (28 cards). #158's DSM boot task for host swappiness: not done.
## Ops
[line removed before the repo went public]
  (filter hosts). `synopkg status ContainerManager` works without sudo. Deploy: `git archive origin/main |
  ssh server 'tar -x -C /srv/jobs-rag'`; `up` rebuilds service+cloudflared; `crawler-up` the crawler; only between crawls.
- Deployed app: https://jobs-rag-ruben-dinis-projects.vercel.app (Vercel MCP; SSO; GET only).
- Eval snapshot = pilot DB: Docker `jobs-rag-db-1`, 55432 (`open -a Docker`; quit after). `migrate` = old image: `up` first.
## Remember
- Voyage: ~64.3M of 200M (run 13 ended at 1,588,201); stop at 150M.
- Tests: Homebrew Postgres 17 on 5432 (`DATABASE_URL=postgres://rubendinis@localhost:5432/postgres`).
- Main checkout's node_modules lacks pdfjs-dist: `pnpm install` there before relying on typecheck.
- Plan numbering: next free 5u, 6e, 7h, 10o, 11f; check `docs/lessons/` first.
- `--delete-branch` fails if a worktree holds it: delete by push. zsh: wrap `$T` test loops in `bash -c`.
