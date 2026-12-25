# CTO state (2026-12-25 ~11:35 UTC, build run)
Server ops commands live in the CTO's local memory, never here. Issue numbers are this repo's; `#NNN` above 100 in docs older than 12-22 = the private `jobs-rag-archive` (map: the 12-22 state in git). In issues and PRs write "the server", never its hardware or paths.
## Orient checks (every cycle). Also read new CPO comments on `needs-acceptance` issues: rulings there get lost (#43).
- CI is free: read the PR's `check` instead of repeating every step. GitHub skips most alarm schedules, so an outage can go unseen for hours.
- App: https://jobs-rag-search.vercel.app (public). Merges to `main` go live by themselves on Vercel; the server doesn't.
- **Build runs never deploy the server: the CTO chat does.** It runs image 821e428 since 12-25 (0007 and 0008 applied). Never run `search:bench --live` on it (12-25: 13 min of load 21, no numbers).
- **After every merge that adds a lesson, before anything else:** `git pull`, `pnpm lessons:tags --push`, `pnpm lessons:check --strict`. Until then every other PR's CI fails with "forgotten tag" (spec §20.1).
- **Never run anything in an engineer's worktree before its final report.** Verify in your own (`git worktree add --detach`, `pnpm install --offline`; `pnpm build` before `pnpm test:built`).
## Next cycle: three engineers can start
1. **#55 (backend-engineer, first: search still fails live).** The periodic warm-up is live and doesn't fix it. Likely cause: ranking reads long `tsv` values in TOAST, outside `shared_buffers`. Its last comment has the measurements and the next steps:
   prove it with `EXPLAIN (ANALYZE, BUFFERS)` on a cold local copy, then the cheapest fix. **It must not change the ranking** while #108 is open. Unblocks #51, #50.
2. **#102, PR 10q (ai-engineer), launch requirement, wanted by 01-08.** Blockers merged. Facts for the brief: `residence()` in both modes; none is normal (~7 in 10 remote ads), `unavailable` = none; the deployed service strips
   `includeUnknownLocation` and doesn't echo it, so 10q can tell it wasn't applied; "names no place" really means "has no tag"; `/api/match`'s body already accepts the flag. The CTO's three points for the CPO are in #100. #103 (10r) follows, frontend.
3. **#41, lesson 12** (docs, $0; frontend-engineer or whoever is free): the crawl table is in its last comment.
## Waiting
- **#108 (CEO): grade 27 cards.** The page is made, in the main checkout. **No ranking change may merge until 6f (#109) has re-run the comparison.** Don't write counts per size or per question anywhere public before that.
- **#112 (CEO):** the watchdog task must run as root; then close #24 and #96 once a scheduled run logs a normal line.
- **#110:** a server image with 5ag, best after 10q (and #55's fix); blocks #100. **#111:** the 12-27 crawl removes the dead boards; then #77 → needs-acceptance.
- CPO: #52 (keep the rank-down? it didn't lower the count of old ads), #104 (retry, and two changed rows on `/about`), #49, #10, and #4, #5, #6, #8, #43, #75, #76, #94.
- #89 closes with #100. #13 waits on #17. #25 waits (`search-embed-deadline` flake). #32 parked until launch. #3 on #77 and #8.
- CTO chat: private vulnerability reporting.
## Remember
- Voyage: ~67.4M of 200M; stop at 150M. A daily crawl may use at most 3M.
- Tests: Homebrew Postgres 17 on 5432: `DATABASE_URL=postgres://$USER@localhost:5432/postgres`. Pilot DB = Docker
  `jobs-rag-db-1`, 55432 (`open -a Docker`; quit after). `gh`: pass `-R RubenSousaDinis/jobs-rag` (two remotes).
- Merge a PR, then check it says MERGED before removing its worktree. Two suites at once are fine. A resumed engineer runs in the background: wait in the foreground for its push, or the run ends and kills it. Next free: 5ah, 1k, 6f, 7k, 10q (planned), 10s, 11g, 13g.
- Paid runs: `pnpm exec tsx --env-file=<main checkout>/.env <script>`, never `.env.local`, with an explicit local DATABASE_URL (plan.md, "How a key reaches a command").
- Two PRs that each pass CI can still break `main` together (#106 + #107: a fake client missed a new method). Merge `main` into the second and typecheck before merging it.
