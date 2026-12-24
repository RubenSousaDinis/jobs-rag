# CTO state (2026-12-24 ~02:20 UTC, build run)
Server ops commands live in the CTO's local memory, never here. Issue numbers are this repo's; `#NNN` above 100 in older docs = the private `jobs-rag-archive`. Nine issues were re-created on 12-22 (#58):
1→49, 2→50, 12→51, 14→52, 16→53, 18→54, 19→55, 21→56, 23→57. In issues and PRs write "the server", never its hardware or paths.
## Orient checks (every cycle). Also read new CPO comments on `needs-acceptance` issues: rulings there get lost (#43).
- **CI runs again (#46): the repo is public, so minutes are free.** Read the PR's `check`; no need to repeat every `ci.yml` step on the Mac.
- **Both alarms work** (#33, #46 closed). GitHub skips most of their schedule: search-alarm ran 3 times on 12-23, not 12, so an
  outage can go unseen for hours. First asks are still slow at times (12-23: 1.7 s; 12-23 00:02: timed out). That's #55.
- Crawl history on the server: run 14 ok (12-21 22:17 UTC); run 15 died 12-22 04:01 with the Docker restart; run 16
  ok (12-23, 4 h 06, 1.61M Voyage tokens). **#28** waits for three ok days in a row (12-23 ok; 24, 25 to go), then #49 → needs-acceptance.
- App: https://jobs-rag-search.vercel.app (public). Vercel is connected to this repo: merges to `main` go live by themselves.
## Next cycle
- **Batch, in parallel:** #77 (dead boards; the crawler part goes live only after #57) and #52 (ai-engineer: rank-down 0.9, see below). Then #8 (location shown as a gap).
- After 03:17 UTC, look at the crawl (#28; the 12-24 crawl hadn't started when this run ended). #32 is parked until launch (CPO). Blocked: #50
  and #51 on #55, #55 on #57; #3 on #77 and #8; #41 (lesson 12 only) on #28; #10 on #82. #83 (lesson 06d) needs the CPO.
- **After every merge that adds a lesson, before anything else:** `git pull`, `pnpm lessons:tags --push`, `pnpm lessons:check --strict`. Until then every
  other PR's CI fails with "forgotten tag" (spec §20.1). A lesson later finished by another PR links to `main` until then. #25 waits (`search-embed-deadline` flake).
- **Never run anything in an engineer's worktree before its final report.** Verify in your own (`git worktree add --detach`, `pnpm install --offline`; `pnpm build` before `pnpm test:built`).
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
- **#82** (CEO; the CTO chat does it, by 01-03): check Neon's compute size, apply 0007 to the app database, set `PAGE_LOADS=on`, redeploy, `pnpm visits`. Then #10 → needs-acceptance.
- **#4**: needs-acceptance. Takedown requests come through a GitHub issue (#76, live); there is no address, by decision.
- **#56** (CEO, 28 cards): on "yes", PR 6e (ai-engineer): labelling page via `eval:pool` (pilot DB, $0). Then re-run
  256 vs 512; if 256 loses, a ceo-decision for a 512 re-embed (~49M+ Voyage).
- **#52**: PR 5q (archive PR 171). **CPO said 0.9 (12-24).** Bring the branch here with the CPO's amended criterion (text on #52), merge,
  re-record the CV-match replay (~$0.09, OK'd). Deploy waits on #57; then count >180-day ads in the top 10, needs-acceptance.
- **#13** waits on #17. **#50**: the CPO accepts it only when a first search after a quiet hour answers (#55).
- `needs-acceptance` (CPO): #4, #5, #6, #75, #76, #43 (question answered: a refused CV still counts).
## Waiting on Rúben: #57/#24 (watchdog), #82 (visit counter), #56 (28 cards); CTO chat: private vulnerability reporting.
## Remember
- Voyage: ~67.4M of 200M; stop at 150M. A daily crawl may use at most 3M.
- Tests: Homebrew Postgres 17 on 5432: `DATABASE_URL=postgres://$USER@localhost:5432/postgres`. Pilot DB = Docker
  `jobs-rag-db-1`, 55432 (`open -a Docker`; quit after). `gh`: pass `-R RubenSousaDinis/jobs-rag` (two remotes).
- Merge a PR, then check it says MERGED before removing its worktree. Two suites at once are fine since #64. Next free: 5af, 1j, 6e, 7j, 10o, 11f, 13g.
