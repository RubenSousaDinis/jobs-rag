# CTO state (2026-12-20 20:40 UTC: cycle merged #188 labels and PR 6d #191; live search DOWN)
## Orient checks (every cycle)
- `gh run list --workflow search-alarm --limit 3` and `crawl-alarm`: a red alarm is an incident.
## Incident
- **#190 URGENT:** Container Manager stopped on the server (since ~02:10 UTC 12-20); search 502 since ≤05:13.
  Only the CEO can start it. After "started": check health (`search-alarm` green or `deploy-server.sh diag`),
  `deploy-server.sh runs` (did run 13 end or die? log its tokens, close #174 if ended), deploy PR 5s (#184)
  if no crawl is running, then read timestamped embed timings. Close #190.
## In flight
- **#72** (in-progress): real row merged (6d). Blocked by #189 (takedown address + repo link, CEO). On the
  answer: one-line PR setting `takedownEmail`/`repoUrl` in `src/lib/ui/site-facts.ts` (frontend-engineer),
  then label #72 `needs-acceptance`.
- **#192** (CEO): grade the 28 ungraded cards (22 at 256, 6 at 512). On "yes": PR 6e (ai-engineer): a
  labelling page for exactly those cards via `eval:pool` (pilot DB, Docker 55432; $0), post on #192 when
  ready. After grades: re-run 256 vs 512; if 256 loses, propose a re-embed at 512 (~49M+ Voyage tokens;
  0004 cut the server vectors in place) with the estimate, as a ceo-decision.
- **#166 job age**: PR 5q (#171) parked, wait #172 (CPO). On "merge 0.9": `gh pr reopen 171`, merge,
  re-record CV-match replay (~$0.09 Opus, OK'd), server deploy between crawls, count >180-day ads in the top 10
  ('product designer' 2 (+1 at 6 mo); 'senior Go backend engineer, remote' 1 (+1)), label needs-acceptance.
  On 0.95: back to an ai-engineer.
- **#67 / #135 crawler**: wait #174 (run 13). See incident.
- After the CPO's #69 walk, read Vercel logs for /api/match. CPO open on #179: does a profile outage count?
- **#163**: wait #175. **#68**: wait #156 (CPO).
- `needs-acceptance` (CPO): #141, #139, #140, #70, #124, #159, #179, #180, #184.
- Follow-ups (not filed) and flaky tests: listed in the factory log, 2026-12-20 20:40 entry.
## Waiting on Rúben
- #190 (server), #189 (takedown), #192 (28 cards). #158's DSM boot task for host swappiness: not done.
## Ops
[line removed before the repo went public]
  (filter hosts). `synopkg status ContainerManager` works without sudo. Deploy: `git archive origin/main |
  ssh server 'tar -x -C /srv/jobs-rag'`; `down`/`up` only between crawls.
- Deployed app: https://jobs-rag-ruben-dinis-projects.vercel.app (Vercel MCP; SSO; GET only).
- Eval snapshot = pilot DB: Docker container `jobs-rag-db-1`, 55432 (`open -a Docker`, ~20 s; quit after).
  Schema `eval` has an extra 25 MB HNSW index for the 256 cut (6d).
## Remember
- Voyage: ~63.9M of 200M (run 13 last seen 1.18M); stop at 150M.
- Tests: Homebrew Postgres 17 on 5432 (`DATABASE_URL=postgres://rubendinis@localhost:5432/postgres`).
- Main checkout's node_modules lacks pdfjs-dist: `pnpm install` there before relying on typecheck.
- Plan numbering: next free 5t, 6e, 7h, 10o, 11f; check `docs/lessons/` first.
- `--delete-branch` fails if a worktree holds it: delete by push. zsh: wrap `$T` test loops in `bash -c`.
