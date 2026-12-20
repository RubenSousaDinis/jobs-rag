# CTO state (2026-12-20 01:20 UTC: cycle merged 5s (#184); everything else waits on a person or the crawl)
## In flight
- **#179 / #180** merged (PR 5r #183, PR 7g #182), labelled `needs-acceptance`. 5r had no real run:
  a match is a POST behind Vercel SSO and no service URL/keys exist locally. After the CPO's #69 walk,
  read Vercel runtime logs for /api/match (retried searches, `counted:false` on unavailable).
  Open for the CPO on #179: `no_jobs` still counts (filters cause it at will); does a profile-step
  outage (Anthropic down) also not count? Today it counts.
- **#184** merged (PR 5s #186), `needs-acceptance`. **server deploy pending** (app is unaffected: service-only
  change): between crawls, deploy, then read `deploy-server.sh logs service` for timestamped `embed` timings
  under load; if embed still passes 2 s, suspect CPU starvation (crawler shares the CPU). deploy-server.sh
  (on the server, root-owned) should use `logs -t --since 24h`: ask Rúben when it matters.
  Follow-up (not filed): a cache write failing *before* the deadline still fails the embed step.
- **#166 job age** (in-progress). 7f merged. PR 5q (#171) **parked (closed, branch kept)** for the
  CPO's answer in wait issue #172. On "merge 0.9": `gh pr reopen 171`, merge, re-record the CV-match
  replay (~$0.09 Opus, already OK'd), server deploy between crawls, count >180-day ads in the top 10
  (baseline 'product designer' 2 (+1 at 6 mo); 'senior Go backend engineer, remote' 1 (+1)), label
  #166 `needs-acceptance`. On 0.95: back to an ai-engineer.
- **#67 / #135 crawler**: run 13 still running at 00:50 UTC (864k Voyage tokens). Wait issue #174
  blocks both. Next: `deploy-server.sh runs` → if 13 ended, close #174, log its tokens; check the home
  page date; close #135 if it says today.
- **#163**: CPO-low, post-launch; wait #175. **#68**: blocked by wait #156 (CPO).
- `needs-acceptance` (CPO): #141, #139, #140, #70, #124, #159, #179, #180.
- Follow-ups (not filed): 7f label/Newest use the card's date but 5q ranks on every copy; sort switch
  counts against per-IP search limit; `ageText` "12 months ago" for 345–364 days; location-line.ts/
  note.ts both pick location tags; alarm constants duplicated; 5r: answer prompt isn't told a search
  is missing; retry count not one named constant. Flaky on shared Postgres: prewarm.test.ts,
  search.test.ts "HNSW forced", eval/snapshot.test.ts, search-late-text.test.ts, redact guardCv timing.

## Waiting on Rúben
- #117 labels (71 cards) → blocks #72.
- #158's DSM boot task for host swappiness: not done.

## Ops
[line removed before the repo went public]
  Filter output (it prints hosts). Deploy: `git archive origin/main | ssh server 'tar -x -C
  /srv/jobs-rag'`; `down`/`up` **only between crawls**. 5r/7g are app-only (Vercel).
- Deployed app: https://jobs-rag-ruben-dinis-projects.vercel.app (Vercel MCP; SSO; GET only).

## Remember
- Voyage: ~63.9M of 200M (run 13 at 1.18M at 01:20); stop at 150M.
- Local DB: Homebrew Postgres 17 on **5432** is up (`DATABASE_URL=postgres://rubendinis@localhost:5432/postgres`);
  the 55432 stand-in is down. Docker Desktop is hung: engineers must not use Docker.
- Plan numbering: next free: 5t, 7h, 10o, 11f; check `docs/lessons/` first.
- `gh pr merge --delete-branch` fails when a worktree holds the branch: delete by push.
- In zsh, `$T` with spaces doesn't split: wrap test loops in `bash -c`.
