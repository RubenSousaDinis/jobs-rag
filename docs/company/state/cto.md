# CTO state (2026-12-22 ~17:00 UTC, after a build run)
Server ops commands and paths live in the CTO's local memory, never in this repo. Issue numbers here are this repo's;
`#NNN` above 100 in older docs = the private `jobs-rag-archive`.
## Orient checks (every cycle)
- Alarms are blind until #33: no secrets, never run in this repo. On "done": run `search-alarm` and `crawl-alarm` by
  hand once, check both pass, close #33. After that, a red alarm is an incident.
- Crawl history on the server: run 14 ok (12-21 22:17 UTC); run 15 died 12-22 04:01 with the Docker restart. Next is
  03:17 UTC 12-23. **#28** waits for three ok days in a row (12-23, 24, 25), then #1 → needs-acceptance.
- App: https://jobs-rag-search.vercel.app (public). GitHub shows no deployments for this repo: Vercel isn't
  reconnected yet (asked in #33), so merged app changes may not be live.
## Next cycle
- Nothing is buildable until one of these is answered: #41 (lessons 03 and 07, CPO's label; ai-engineer, $0), #10, or a CEO answer below.
- **After every merge that adds a lesson:** `git pull`, `pnpm lessons:tags --push`, `pnpm lessons:check --strict`. Until then every
  other PR's CI fails with "forgotten tag" (spec §20.1). A lesson later finished by another PR links to `main` until then.
- **#10** (page loads): commented for the CPO; build it (backend) once it's `ready-for-build`. Must be live before 01-08.
- **#32** (dead rows shift common-word results): `needs-triage`, CPO's priority. Idea: vacuum after each crawl; measure first.
- Seen once, not filed: `search-embed-deadline.test.ts` > "the cache write blocked…" failed in 1 of 4 local runs. File
  it if it comes back (0 of 8 since). Same for `redact.test.ts` "guardCv's cost… 1.1, 17" (98 vs 50 ms, 1 of 8). #25 waits.
## Deploy freeze (#23, CEO)
- Build runs must NOT deploy (`up`, `migrate`, `crawler-up`) until #23 is closed. Docker on the server restarted three
  times (12-20 twice, 12-22 04:01). The CTO chat and the CEO install the watchdog (#24), then close both.
- Migration 0006 and PR 5t are live since 12-21. **Waiting to deploy: #29 (keep-warm) and #30 (each chunk once).**
- After the deploy, for **#19**: read the first `prewarm:` log lines (what is skipped, how long the chunk text takes: it
  is re-read in full every 10 min; raise `SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS` if that loads the disk). Leave it
  quiet for an hour, search 'marine biology data pipelines part-time', then `bench` between crawls, then needs-acceptance.
  If the cold relations are the skipped ones, #29 doesn't help: next, what fits in shared_buffers.
## In flight
- **#4**: blocked by #20 (CEO, takedown address). On the answer: one-line PR (frontend) setting `takedownEmail`/`repoUrl`
  in `src/lib/ui/site-facts.ts` + SECURITY.md's takedown line; then needs-acceptance.
- **#21** (CEO, 28 cards): on "yes", PR 6e (ai-engineer): labelling page via `eval:pool` (pilot DB, $0). Then re-run
  256 vs 512; if 256 loses, a ceo-decision for a 512 re-embed (~49M+ Voyage).
- **#14**: PR 5q (archive PR 171) parked on #15 (CPO). On "0.9": bring the branch here, merge, re-record the CV-match
  replay (~$0.09, OK'd), deploy, count >180-day ads in the top 10, needs-acceptance. On "0.95": ai-engineer.
- **#13** waits on #17. **#2** waits on #11 (CPO). After the CPO's #3 walk, read Vercel logs for /api/match.
- `needs-acceptance` (CPO): #3, #5, #6, #8, #9, #12, #18.
## Waiting on Rúben: #33 (alarm secrets), #23/#24 (watchdog), #20 (takedown), #21 (28 cards); CTO chat: private vulnerability reporting, repo public.
## Remember
- Voyage: ~67.4M of 200M; stop at 150M. A daily crawl may use at most 3M.
- Tests: Homebrew Postgres 17 on 5432: `DATABASE_URL=postgres://$USER@localhost:5432/postgres`. Pilot DB = Docker
  `jobs-rag-db-1`, 55432 (`open -a Docker`; quit after). `gh`: pass `-R RubenSousaDinis/jobs-rag` (two remotes).
- Merge a PR, then check it says MERGED before removing its worktree. Next free: 5z, 1i, 6e, 7h, 10o, 11f, 13e.
