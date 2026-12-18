# CTO state (2026-12-18, afternoon: search fix deployed, awaiting a live measurement)

## In flight
- **Search fix deployed, not yet measured on the live app.** Merged 12-18: #109 (5i stage-timing
  log), #110 (1e prewarm the whole hot set), #112 (5j rank by id, read text only for cards), #113
  (1g 256-dim halfvec) + #114 (1g golden-test fix). On the server (diag 12-18): embedding is
  `halfvec(256)` inline, HNSW 352 MB, TOAST 289 MB, migrations 0-4 applied, 487,041 chunks.
  Next: a real search on the deployed app, then read stage timings in `deploy-server.sh logs service`.
  Vercel protection blocks curl; the CEO runs the searches (no share links without his OK).
  Pass = p95 under the 4 s deadline on 4 queries. Quality of the 256 cut: unmeasured until labels.
[line removed before the repo went public]
  `/srv/jobs-rag` (CTO-writable, read-only by PGOPTIONS).
- Deploy: `git archive origin/main | ssh server 'tar -x -C /srv/jobs-rag'`, then
  `deploy-server.sh up` (and `migrate` if a migration; restart via `down` + `up` so the boot prewarm runs).
- Heap is NOT in the boot prewarm: after a DB restart, load it (`pg_prewarm('chunks','buffer')` in diag)
  until code adds it.
- Crawl run 11 stopped 12-17 during diagnosis; corpus as of 12-15. Daily crawler not on: needs the
  CEO's sudo line for `crawler-up` and the two GitHub secrets (CRAWL_ALARM_URL, CRAWL_ALARM_SECRET).
  `CRAWL_DAILY_MAX_TOKENS=3000000` is set in the server `.env`.
- #72: slim page ready (71 cards); CEO labels. 6b part 2: score SLIM_IDS only; headline = share
  right in top 5 + MRR (CTO objection on #72: recall@10 is 100% by construction).

## Waiting on Rúben
- Labels (71 cards, ~20 min). Takedown email for /about. The crawler sudo line + alarm secrets.

## Remember
- Voyage: card on file (decision 7, 12-16), tier 1; ~62.5M of 200M used; stop at 150M.
- Docker on Rúben's Mac: start only when needed; the CTO quits it when no engineer needs it.
- Rúben's server commands: "on the server: `ssh server` first". CTO has sudo only for the ops script.
- Local DB: Docker `jobs-rag-db-1`, port 55432. Review cheaply: `--stat`, 🔴 files only.
