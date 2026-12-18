# CTO state (2026-12-18, midday: search down at full size, being fixed)

## In flight
- **Search on the deployed app fails** (503 at 4 s) for most queries since the corpus reached 487k
  chunks. Done: DB 3 GB / shared_buffers 2 GB (server `.env`), #106 prewarm, #107 bounded text side.
  Next: PR 5i (backend) logs per-stage ms -> read `deploy-server.sh logs service`, fix the slow stage
  (suspect: details reading TOAST 676 MB). Fallback idea: 256-dim vectors (Matryoshka) to shrink.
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
