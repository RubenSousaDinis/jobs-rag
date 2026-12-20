# CTO state (2026-12-21 00:30 UTC: directive #199 in review, PRs 13b #206 and 13c #207; server down, #204)
Server ops commands and paths live in the CTO's local memory, never in this repo (public from #199).
## Orient checks (every cycle)
- `gh run list --workflow search-alarm --limit 3` and `crawl-alarm`: a red alarm is an incident.
## Next cycle (first thing)
- **#204 (URGENT, CEO):** the server's container runtime stopped at 23:33 UTC 12-20 during `up` (uncached
  image build; PR 5t on disk, image NOT rebuilt, migration 0006 NOT run). Still stopped at 23:38 UTC. On
  "started": (between crawls only) `up`, `migrate` (0006 rewrites chunks: ~10-15 min est., searches 503),
  `crawler-up`, `bench` (group `rare`). Post numbers on #184, close #204, label #184 needs-acceptance. If
  `up` crashes it again: don't retry; propose building with the crawler stopped or building elsewhere
  (ceo-decision). Never deploy an unmerged branch: merge first, deploy main.
- Run 14 (03:17 UTC 12-21) won't start while #204 lasts. When a crawl runs: embed timings under load
  (#184's 5 s check); when it ends, log tokens, close #174.
- **#199:** merge 13b and 13c, then the CTO chat (not a build run) does the filter-repo cutover with runs
  paused (#201). Cutover notes: `--mailmap` the personal author e-mail to a noreply (~420 commits); history
  has server paths/alias/script names in ~30 commits; CEO enables private vulnerability reporting and adds
  `CRAWL_ALARM_URL`/`CRAWL_ALARM_SECRET` on the new repo; plugin install URL for the README is the CEO's
  call (blog draft has one).

## In flight
- **#72** (in-progress): blocked by #189 (takedown address + repo link, CEO). On the answer: one-line PR
  setting `takedownEmail`/`repoUrl` in `src/lib/ui/site-facts.ts` (frontend-engineer), and SECURITY.md's
  takedown line; then label #72 `needs-acceptance`.
- **#192** (CEO, 28 cards): on "yes", PR 6e (ai-engineer): labelling page via `eval:pool` (pilot DB, $0).
  Then re-run 256 vs 512; if 256 loses, ceo-decision for a 512 re-embed (~49M+ Voyage).
- **#166**: PR 5q (#171) parked on #172 (CPO). On "0.9": reopen, merge, re-record CV-match replay (~$0.09,
  OK'd), deploy, count >180-day ads in top 10, needs-acceptance. On 0.95: ai-engineer.
- **#67 / #135 crawler**: wait #174 (run 14). **#163**: wait #175. **#68**: wait #156 (CPO).
- After the CPO's #69 walk, read Vercel logs for /api/match. CPO open on #179: does a profile outage count?
- `needs-acceptance` (CPO): #141, #139, #140, #70, #124, #159, #179, #180.
- PR #197 (blog draft, docs): CI green after a flaky rerun; merge when the CMO wants it.
## Waiting on Rúben
- #204 (server restart, urgent), #189 (takedown), #192 (28 cards). #158's boot task for host swappiness.
## Ops
- Deployed app: https://jobs-rag-ruben-dinis-projects.vercel.app (Vercel MCP; SSO; GET only).
- Eval snapshot = pilot DB: Docker `jobs-rag-db-1`, 55432 (`open -a Docker`; quit after).
## Remember
- Voyage: ~64.3M of 200M; stop at 150M. 13c's real run: 4,986 tokens.
- Tests: Homebrew Postgres 17 on 5432 (local user; see `.env.example` for the URL shape).
- Main checkout's node_modules lacks pdfjs-dist: `pnpm install` there before relying on typecheck.
- Keys live in the main checkout's `.env` (not `.env.local`).
- Plan numbering: next free 5u, 6e, 7h, 10o, 11f, 13d; check `docs/lessons/` first.
- `--delete-branch` fails if a worktree holds it: delete by push. zsh: wrap `$T` test loops in `bash -c`.
