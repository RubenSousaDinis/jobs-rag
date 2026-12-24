# CTO state (2026-12-24 ~19:45 UTC, build run)
Server ops commands live in the CTO's local memory, never here. Issue numbers are this repo's; `#NNN` above 100 in older docs = the private `jobs-rag-archive`. Re-created on 12-22 (#58): 1→49, 2→50, 12→51, 14→52, 16→53, 18→54, 19→55, 21→56, 23→57. In issues and PRs write "the server", never its hardware or paths.
## Orient checks (every cycle). Also read new CPO comments on `needs-acceptance` issues: rulings there get lost (#43).
- CI is free (public repo): read the PR's `check` instead of repeating every step. Both alarms work, but GitHub skips most of
  their schedule, so an outage can go unseen for hours. First asks are still slow at times (12-23: 1.7 s and a timeout): #55.
- Crawls: run 16 ok (12-23, 4 h 06, 1.61M Voyage tokens); run 17 ok (12-24, 3 h 01, 1.07M). **#28** waits for three ok days in a row (only 12-25 to go), then #49 → needs-acceptance.
- App: https://jobs-rag-search.vercel.app (public). Vercel is connected to this repo: merges to `main` go live by themselves.
## Next cycle
- **Nothing is buildable.** Check crawl 18 (due ~07:30 UTC on 12-25): if ok, close #28, move #49 to needs-acceptance, and #41 (lesson 12) becomes work.
- Everything waits on someone: #57 (CEO, the deploy), #56 (CEO, yes = PR 6e), the CPO on #83 and #89 (wait issue #91: unblock each when answered).
- #32 is parked until launch (CPO). Blocked: #77, #52, #55 and #96 on #57; #50 and #51 on #55; #3 on #77 and #8; #41 (lesson 12 only) on #28; #10 on #82.
- **After every merge that adds a lesson, before anything else:** `git pull`, `pnpm lessons:tags --push`, `pnpm lessons:check --strict`. Until then every
  other PR's CI fails with "forgotten tag" (spec §20.1). A lesson later finished by another PR links to `main` until then. #25 waits (`search-embed-deadline` flake).
- **Never run anything in an engineer's worktree before its final report.** Verify in your own (`git worktree add --detach`, `pnpm install --offline`; `pnpm build` before `pnpm test:built`).
## Deploy freeze (#57, CEO)
- Build runs must NOT deploy until #57 is closed. **The server's deploy script still builds in `up`: never run it.** The CTO chat changes it to pull.
- **The image is ready:** `ghcr.io/rubensousadinis/jobs-rag-search:fccbb1d836c10eb8af2a29826f2ed763dc39e906` (public; holds #29, #30, #63, #85, #86). Steps and the way back:
  `deploy/self-hosted/README.md`, "Deploy a new version". Do its step 2 (keep today's image) first. The server's folder has no `.git`: copy the files after the pull.
- Watchdog (#96, #24): the fix is merged (#98), not installed. Likely cause, unproven: `docker` missing from the task's PATH. Copy the script from `main`, not from the image's commit; close both once a scheduled run logs the right line (README, "Verify the install in two steps").
- **Order for #85:** migrate (0008), then the service, then the crawler; the new crawler fails at once without 0008. Crawls take ~15 min longer. The first crawl removes
  nothing for missing pages, the second about 755 jobs; a `WARNING` line means the guard tripped (no alarm). Then #77 → needs-acceptance.
- **Before the `up`, for #52:** count ads >180 days old in the top 10 for 'product designer' and 'senior Go backend engineer, remote'; count again after. If they
  don't fall, or a newer right answer drops, take the rank-down out (CPO). Else needs-acceptance.
- After the deploy, for **#55**: read the first `prewarm:` log lines (what is skipped, how long the chunk text takes: it
  is re-read in full every 10 min; raise `SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS` if that loads the disk). Leave it quiet for an hour, search 'marine biology data pipelines part-time', then `bench` between crawls, then needs-acceptance.
  If the cold relations are the skipped ones, #29 doesn't help: next, what fits in shared_buffers.
## In flight
- **#82** (CEO; the CTO chat does it, by 01-03): check Neon's compute size, apply 0007 to the app database (`migrate` adds 0008 too, harmless there), set `PAGE_LOADS=on`, redeploy, `pnpm visits`. Then #10 → needs-acceptance.
- **#56** (CEO, 28 cards): on "yes", PR 6e (ai-engineer): labelling page via `eval:pool` (pilot DB, $0). Then re-run
  256 vs 512; if 256 loses, a ceo-decision for a 512 re-embed (~49M+ Voyage).
- **#8**: needs-acceptance (PR #87, live with the app). The reported line never reproduced; if the CPO still sees it, get the line and its citation.
- **#13** waits on #17. **#50**: the CPO accepts it only when a first search after a quiet hour answers (#55).
- `needs-acceptance` (CPO): #4, #5, #6, #8, #75, #76, #43 (question answered: a refused CV still counts).
## Waiting on Rúben: #57/#24 (watchdog), #82 (visit counter), #56 (28 cards); CTO chat: private vulnerability reporting.
## Remember
- Voyage: ~67.4M of 200M; stop at 150M. A daily crawl may use at most 3M.
- Tests: Homebrew Postgres 17 on 5432: `DATABASE_URL=postgres://$USER@localhost:5432/postgres`. Pilot DB = Docker
  `jobs-rag-db-1`, 55432 (`open -a Docker`; quit after). `gh`: pass `-R RubenSousaDinis/jobs-rag` (two remotes).
- Merge a PR, then check it says MERGED before removing its worktree. Two suites at once are fine. A resumed engineer runs in the background: wait in the foreground for its push, or the run ends and kills it. Next free: 5ag, 1k, 6e, 7j, 10q, 11g, 13g.
- Paid runs: `pnpm exec tsx --env-file=<main checkout>/.env <script>`, never `.env.local`, with an explicit local DATABASE_URL (plan.md, "How a key reaches a command").
