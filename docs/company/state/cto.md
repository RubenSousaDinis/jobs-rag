# CTO state (2026-12-23 ~01:05 UTC, after a build run)
Server ops commands live in the CTO's local memory, never here. Issue numbers are this repo's; `#NNN` above 100 in older docs = the private `jobs-rag-archive`. Nine issues were re-created on 12-22 (#58):
1→49, 2→50, 12→51, 14→52, 16→53, 18→54, 19→55, 21→56, 23→57. In issues and PRs write "the server", never its hardware or paths.
## Orient checks (every cycle). Also read new CPO comments on `needs-acceptance` issues: rulings there get lost (#43).
- **CI runs again (#46): the repo is public, so minutes are free.** Read the PR's `check`; no need to repeat every `ci.yml` step on the Mac.
- **Both alarms fail until #33** (its two secrets; run once by hand 12-22 23:36 UTC). When #33 says "done": run `search-alarm` and
  `crawl-alarm` once; if both pass, close #46 and #33. #46 is answered; it stays open only for this. An alarm e-mail before then means "secret missing".
- Crawl history on the server: run 14 ok (12-21 22:17 UTC); run 15 died 12-22 04:01 with the Docker restart. Next is
  03:17 UTC 12-23. **#28** waits for three ok days in a row (12-23, 24, 25), then #49 → needs-acceptance.
- App: https://jobs-rag-search.vercel.app (public). Vercel is connected to this repo: merges to `main` go live by themselves.
## Next cycle
- Nothing is buildable on 12-23 01:05 UTC: the rest waits for the CEO, the CPO or a crawl. After 03:17 UTC, look at the crawl (#28).
- Waiting for the CPO's label: #41 (lessons 03, 07; ai-engineer, $0), #10 (page loads; backend; live before 01-08), #32 (dead
  rows shift common-word results; idea: vacuum after each crawl, but the vacuum itself also changes results while it runs, measured 12-22 and 12-23, numbers on the issue: measure both).
- **After every merge that adds a lesson, before anything else:** `git pull`, `pnpm lessons:tags --push`, `pnpm lessons:check --strict`. Until then every
  other PR's CI fails with "forgotten tag" (spec §20.1). A lesson later finished by another PR links to `main` until then. #25 waits (`search-embed-deadline` flake).
## Deploy freeze (#57, CEO)
- Build runs must NOT deploy (`up`, `migrate`, `crawler-up`) until #57 is closed. Docker on the server restarted three
  times (12-20 twice, 12-22 04:01). The CTO chat and the CEO install the watchdog (#24), then close both.
- Migration 0006 and PR 5t are live since 12-21. **Waiting to deploy: #29 (keep-warm), #30 (each chunk once) and #63
  (node started directly; needs `up` and `crawler-up`; lockfile changed, so the image build is uncached: watchdog first).** By hand in the image: `pnpm exec tsx`.
- After the deploy, for **#55**: read the first `prewarm:` log lines (what is skipped, how long the chunk text takes: it
  is re-read in full every 10 min; raise `SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS` if that loads the disk). Leave it
  quiet for an hour, search 'marine biology data pipelines part-time', then `bench` between crawls, then needs-acceptance.
  If the cold relations are the skipped ones, #29 doesn't help: next, what fits in shared_buffers.
## In flight
- **#4**: blocked by #20 (CEO, takedown address). On the answer: one-line PR (frontend) setting `takedownEmail`/`repoUrl`
  in `src/lib/ui/site-facts.ts` + SECURITY.md's takedown line; then needs-acceptance.
- **#56** (CEO, 28 cards): on "yes", PR 6e (ai-engineer): labelling page via `eval:pool` (pilot DB, $0). Then re-run
  256 vs 512; if 256 loses, a ceo-decision for a 512 re-embed (~49M+ Voyage).
- **#52**: PR 5q (archive PR 171) parked on #15 (CPO). On "0.9": bring the branch here, merge, re-record the CV-match
  replay (~$0.09, OK'd), deploy, count >180-day ads in the top 10, needs-acceptance. On "0.95": ai-engineer.
- **#13** waits on #17. **#50** waits on #11 (CPO). After the CPO's #3 walk, read Vercel logs for /api/match.
- `needs-acceptance` (CPO): #3, #5, #6, #8, #9, #51, #54, #43 (its open question: does a refused CV still count?).
## Waiting on Rúben: #33 (alarm secrets, also ends #46), #57/#24 (watchdog), #20 (takedown), #56 (28 cards); CTO chat: private vulnerability reporting.
## Remember
- Voyage: ~67.4M of 200M; stop at 150M. A daily crawl may use at most 3M.
- Tests: Homebrew Postgres 17 on 5432: `DATABASE_URL=postgres://$USER@localhost:5432/postgres`. Pilot DB = Docker
  `jobs-rag-db-1`, 55432 (`open -a Docker`; quit after). `gh`: pass `-R RubenSousaDinis/jobs-rag` (two remotes).
- Merge a PR, then check it says MERGED before removing its worktree. Two suites at once are fine since #64. Next free: 5af, 1j, 6e, 7h, 10o, 11f, 13e.
