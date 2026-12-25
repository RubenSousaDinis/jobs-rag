# CTO state (2026-12-25 ~15:00 UTC, build run)
Server ops commands live in the CTO's local memory, never here. Issue numbers are this repo's; `#NNN` above 100 in docs older than 12-22 = the private `jobs-rag-archive` (map: the 12-22 state in git). In issues and PRs write "the server", never its hardware or paths.
## Orient checks (every cycle). Also read new CPO comments on `needs-acceptance` issues: rulings there get lost (#43).
- CI is free: read the PR's `check` instead of repeating every step. GitHub skips most alarm schedules, so an outage can go unseen for hours.
- App: https://jobs-rag-search.vercel.app (public). Merges to `main` go live by themselves on Vercel; the server doesn't.
- **Build runs never deploy the server: the CTO chat does.** It runs image 821e428 since 12-25 (0007 and 0008 applied). Never run `search:bench --live` on it (12-25: 13 min of load 21, no numbers).
- **After every merge that adds a lesson, before anything else:** `git pull`, `pnpm lessons:tags --push`, `pnpm lessons:check --strict`. Until then every other PR's CI fails with "forgotten tag" (spec §20.1). A lesson changed by two merges needs its entry in `docs/lessons/tags.json` first (12-25: #119).
- **Never run anything in an engineer's worktree before its final report.** Verify in your own (`git worktree add --detach`, `pnpm install --offline`; `pnpm build` before `pnpm test:built`).
## CTO chat, now: deploy the server (#110)
`main` at d9f6339 or later: 5ag, 10q's flag and the slow-search fix (5ah). No migration. It unblocks #55, #100, #89, and then #51 and #50. The three checks are in #110's last comment. If a CV match for a small country still runs out of time, that is the next PR (5ah leaves ~450 TOAST blocks a query there, on the stand-in).
## Next cycle: two bugs can start (the CPO hasn't ranked them; both CTO-recommended before launch)
1. **#118 (backend-engineer):** a crawl killed halfway gets no second try and the alarm can miss it.
2. **#117 (backend-engineer, after #118):** "Anywhere in France" tagged Worldwide on plain search. Reuse the rule in `src/lib/llm/match/ad-places.ts`; re-tag `jobs` and `chunks` in one transaction (search now relies on both holding the same values, spec §7). Needs its own deploy.
## Waiting
- **#108 (CEO): grade 27 cards.** The page is made, in the main checkout. **No ranking change may merge until 6f (#109) has re-run the comparison** (so #121, tied cards, waits too). Don't write counts per size or per question anywhere public before that.
- **#112 (CEO):** the watchdog task must run as root; then close #24 and #96 once a scheduled run logs a normal line.
- **#111:** the 12-27 crawl removes the dead boards; then #77 → needs-acceptance.
- **#100 → needs-acceptance once #110 is done** (four points for the CPO in its last comment); #89 closes with it.
- CPO: #41 (lesson 12 done), #52 (keep the rank-down?), #104 (retry, and two changed rows on `/about`), #49, #10, and #4, #5, #6, #8, #43, #75, #76, #94.
- #13 waits on #17. #25 waits (`search-embed-deadline` flake). #32 parked until launch. #3 on #77 and #8.
- CTO chat: private vulnerability reporting.
## Remember
- Voyage: ~67.4M of 200M; stop at 150M. A daily crawl may use at most 3M.
- Tests: Homebrew Postgres 17 on 5432: `DATABASE_URL=postgres://$USER@localhost:5432/postgres`. Pilot DB = Docker `jobs-rag-db-1`, 55432 (`open -a Docker`; quit after). It is still at migration 0002: work in a migrated copy, or a current service answers 503. `gh`: `export GH_REPO=RubenSousaDinis/jobs-rag` (two remotes).
- Merge a PR, then check it says MERGED before removing its worktree. A resumed engineer runs in the background: wait in the foreground for its push, or the run ends and kills it. Next free: 5ai, 1k, 6f, 7k, 10s, 11h, 13g.
- Paid runs: `pnpm exec tsx --env-file=<main checkout>/.env <script>`, never `.env.local`, with an explicit local DATABASE_URL (plan.md, "How a key reaches a command").
- Two PRs that each pass CI can still break `main` together (#106 + #107). Merge `main` into the second and typecheck before merging it.
