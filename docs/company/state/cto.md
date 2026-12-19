# CTO state (2026-12-19 23:24 UTC: idle cycles; run 13 at 153k tokens, everything waits on a person or the crawl)
## In flight
- **#166 job age / Newest** (in-progress). PR 7f (#170) merged, live on Vercel. PR 5q (#171, 180-day
  rank-down, factor 0.9) reviewed, code accepted, **held**: fixture recall@5 51→50/57, MRR 0.904→0.844,
  only through stale gold answers. CPO question in wait issue #172 (blocks #166); answer lands on #166.
  On "merge 0.9": merge #171, re-record the CV-match replay (~$0.09 Opus, already OK'd), deploy to the
  server **without killing the crawl** (see Ops), then count >180-day ads in the top 10. Baseline on the
  deployed app 2026-12-19: 'product designer' 2 (+1 at 6 months); 'senior Go backend engineer, remote'
  1 (+1). Then label #166 `needs-acceptance`. If the CPO picks 0.95, send it back to an ai-engineer.
- **#67 / #135 crawler**: crawler on since #118 closed. Run 12 aborted (db restarted under it). Run 13
  started 23:05 UTC (~4 h pass, ≈03:00 UTC 12-20), 144k Voyage tokens at 23:22. Wait issue **#174**
  blocks #67 and #135. Next cycle: `deploy-server.sh runs` → run 13 ended? close #174, log its tokens;
  check the home page date and close #135 if it says today.
- **#163** (two-column PDF): CPO said low/post-launch; wait issue **#175** keeps it off the frontier.
- **#68 plain-words search** (in-progress), blocked by wait issue #156 (CPO's two questions).
- `needs-acceptance` (CPO): #141, #139, #140, #70, #124, #159. #163: CPO-low, post-launch.
- Follow-ups (not filed): 7f's posted label and Newest use the card's own date, 5q's rank uses every
  copy (a card can rank fresh but say "Posted 8 months ago"); a sort switch re-runs the search and
  counts against the per-IP limit (120/h); sort carries to a new query (CPO to judge at acceptance);
  `ageText` says "12 months ago" for 345–364 days; location-line.ts/note.ts both pick location tags;
  alarm constants duplicated. Flaky on shared Postgres: prewarm.test.ts, search.test.ts "HNSW forced",
  eval/snapshot.test.ts, once search-late-text.test.ts.

## Waiting on Rúben
- #117 labels (71 cards) → blocks #72.
- #158's DSM boot task for host swappiness: not done. Shmem 2.05 GB at 22:55 (fine; reopen #162 < 1.9 GB).

## Ops
[line removed before the repo went public]
  Filter output: it prints hosts. `ps` is broken (Go template); use `stats`.
- Deploy: `git archive origin/main | ssh server 'tar -x -C /srv/jobs-rag'`, `migrate` if
  needed, then `down` + `up` **only between crawls** (down kills the crawl: run 12). Before `down`:
  `docker compose stop crawler` via the script if it can; after `up`: `crawler-up`. Main deployed on
  the server at 65d37fc (7f is app-only, Vercel; no server deploy needed).
- Deployed app: https://jobs-rag-ruben-dinis-projects.vercel.app via Vercel MCP `web_fetch_vercel_url`
  (pages are large: have a haiku agent parse them).

## Remember
- Voyage: ~62.9M of 200M used (+run 12's 76k, +run 13 in progress); stop at 150M.
- Local DB: Homebrew Postgres stand-in on 55432 (`/tmp/jrpg`). Docker Desktop is **hung** (`docker ps`
  never returns); engineers must not use Docker. Quit it once nobody needs it (CEO's Mac).
- Plan numbering: next free: 5r, 7g, 10o, 11f; check `docs/lessons/` before naming a PR.
- `gh pr merge --delete-branch` fails when a local worktree holds the branch: delete by push.
- factory-run counts every open PR as work, so held #171 alone starts cycles; two idle cycles stop the
  runs (by design). Factory feedback for the CEO: a held PR has no way off the frontier.
- In zsh, `set -- $pair` doesn't split: wrap loops in `bash -c`.
