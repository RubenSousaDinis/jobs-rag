# CTO state (2026-12-22 11:40 UTC: public-repo cutover done by the CTO chat; runs paused, restart after)
Server ops commands and paths live in the CTO's local memory, never in this repo (public from #199).
## Cutover (12-22): issue numbers changed
- This repo is new (filtered history, 171 commits); the old one is private `jobs-rag-archive` (old PRs, closed issues).
  Open issues were transferred, old→new: 67→1 68→2 69→3 72→4 73→5 91→6 122→7 124→8 135→9 148→10 156→11 159→12
  163→13 166→14 172→15 174→16 175→17 179→18 184→19 189→20 192→21 198→22 204→23 210→24 222→25. `#NNN` above
  100 in docs = archive numbers. Re-add blocked-by edges if a transfer dropped them (check #24→#23, #4→#20).
- **#23 (was #204) cause found:** Immich's ffmpeg crash storm (01-04 UTC) panics dockerd; containers stay down.
  CEO upgraded Immich to v4.0.1 on 12-22; check overnight. Watchdog script is on the server, install pending (CEO).
- CEO still to do: secrets `CRAWL_ALARM_URL`/`CRAWL_ALARM_SECRET`, Vercel reconnect, private vuln reporting, flip public.
- App is public at https://jobs-rag-search.vercel.app (protection off 12-22). Takedown address (#20) still missing.
## Orient checks (every cycle)
- `gh run list --workflow search-alarm --limit 3` and `crawl-alarm`: a red alarm is an incident.
## Next cycle (first thing)
- **#204 deploy freeze (CEO):** the stack has been up since 11:40 UTC 12-21 (the CTO chat ran `up`). Build runs must NOT
  deploy (`up`, `migrate`, `crawler-up`) until #204 is closed. The CTO chat with the CEO: install the 5u watchdog
  (#211, `deploy/self-hosted/ensure-up.sh`, README verify step, service list includes the tunnel), then close #210
  (#210 is marked blocked by #204 so build runs skip it; unlink if #204 closes first).
  Then, between crawls: hold file, `migrate` (0006, ~10-15 min, searches 503), remove the hold file, `crawler-up`,
  `bench` (group `rare`). Post the numbers on #184 and label it needs-acceptance.
- Run 14 didn't run (crawler down). #174 waits for the first crawl after `crawler-up`: embed timings under load
  (#184's 5 s check); log its tokens, then close #174.
- **#199 closed** (13b, 13c merged). The public cutover is the CTO chat's, not a build run's, with runs
  paused (#201). Cutover notes: `--mailmap` the personal author e-mail to a noreply (~420 commits); history
  has server paths/alias/script names in ~30 commits; CEO enables private vulnerability reporting and adds
  `CRAWL_ALARM_URL`/`CRAWL_ALARM_SECRET` on the new repo; plugin install URL for the README is the CEO's
  call (blog draft has one). Also decide whether `filter-repo --replace-text` scrubs the old
  "owner applies to jobs" lines from history (#217; HEAD is clean, the guard now blocks them).
## In flight
- **#72**: blocked by #189 (CEO). On the answer: one-line PR (frontend) setting `takedownEmail`/`repoUrl` in
  `src/lib/ui/site-facts.ts` + SECURITY.md's takedown line; then #72 `needs-acceptance`.
- **#192** (CEO, 28 cards): on "yes", PR 6e (ai-engineer): labelling page via `eval:pool` (pilot DB, $0).
  Then re-run 256 vs 512; if 256 loses, ceo-decision for a 512 re-embed (~49M+ Voyage).
- **#166**: PR 5q (#171) parked on #172 (CPO). On "0.9": reopen, merge, re-record CV-match replay (~$0.09,
  OK'd), deploy, count >180-day ads in top 10, needs-acceptance. On 0.95: ai-engineer.
- **#67 / #135 crawler**: wait #174 (run 14). **#163**: wait #175. **#68**: wait #156 (CPO).
- After the CPO's #69 walk, read Vercel logs for /api/match. CPO open on #179: does a profile outage count?
- #218 reframed CPO docs (vision, PRDs 001/003/006) and CMO docs (positioning, growth, launch plan):
  owners review; growth.md needs a new "number behind it" (CMO). 
- **#219** (flaky tests): 2 of 3 fixed (#221). Blocked by wait #222: on a CI fast-path failure, paste it on #219, close #222.
- `needs-acceptance` (CPO): #141, #139, #140, #70, #124, #159, #179, #180.
## Waiting on Rúben: #204/#210 (watchdog install, CTO chat), #189 (takedown), #192 (28 cards), #158 (swappiness boot task).
## Ops
- Deployed app: https://jobs-rag-search.vercel.app (public since 12-22).
- Eval snapshot = pilot DB: Docker `jobs-rag-db-1`, 55432 (`open -a Docker`; quit after).
## Remember
- Voyage: ~64.3M of 200M; stop at 150M. 13c's real run: 4,986 tokens.
- Tests: Homebrew Postgres 17 on 5432: `DATABASE_URL=postgres://$USER@localhost:5432/postgres` (test DBs get random names). Main checkout: `pnpm install` before typecheck (pdfjs-dist).
- Keys: main checkout's `.env`. `--delete-branch` fails if a worktree holds it (delete by push). Plan numbering: next free 5w, 6e, 7h, 10o, 11f, 13d; check `docs/lessons/` first.
