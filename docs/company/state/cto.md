# CTO state (2026-12-18, evening: every in-progress issue blocked on a CEO wait issue)

## In flight
- **Search fix deployed, not yet measured on the live app.** Merged 12-18: #109 (5i stage-timing
  log), #110 (1e prewarm the whole hot set), #112 (5j rank by id, read text only for cards), #113
  (1g 256-dim halfvec) + #114 (1g golden-test fix). On the server (diag 12-18): embedding is
  `halfvec(256)` inline, HNSW 352 MB, TOAST 289 MB, migrations 0-4 applied, 487,041 chunks.
  Next: a real search on the deployed app, then read stage timings in `deploy-server.sh logs service`.
  Vercel protection blocks curl; the Vercel connector's fetch creates a 23 h share link, so it
  needs the CEO's OK: asked in **#116** (A = share-link OK, B = he runs 4 searches). Build-run
  check 12-18 evening: the service log held only health/corpus requests, no search since deploy.
  Pass = p95 under the 4 s deadline on 4 queries. Quality of the 256 cut: unmeasured until labels.
[line removed before the repo went public]
  `/srv/jobs-rag` (CTO-writable, read-only by PGOPTIONS).
- Deploy: `git archive origin/main | ssh server 'tar -x -C /srv/jobs-rag'`, then
  `deploy-server.sh up` (and `migrate` if a migration; restart via `down` + `up` so the boot prewarm runs).
- Boot prewarm (#110, `src/service/prewarm.ts`) covers the chunk heap too (tier 4), within
  shared_buffers; TOAST goes to the OS cache best-effort.
- Crawl run 11 stopped 12-17 during diagnosis; corpus as of 12-15. Daily crawler not on: needs the
  CEO's sudo line for `crawler-up` and the two GitHub secrets (CRAWL_ALARM_URL, CRAWL_ALARM_SECRET).
  `CRAWL_DAILY_MAX_TOKENS=3000000` is set in the server `.env`.
- #72: slim page ready (71 cards); CEO labels. 6b part 2: score SLIM_IDS only; headline = share
  right in top 5 + MRR (CTO objection on #72: recall@10 is 100% by construction).

## Waiting on Rúben (ceo-decision issues, linked as GitHub blockers)
- #116 live search measurement -> blocks #103, #68, #69. On "A": measure via the connector.
- #117 labels (71 cards) -> blocks #72. #118 crawler-up + alarm secrets -> blocks #67
  (recommended after #116 passes: server has ~0.9 GB free). Takedown email: PR 13 list (#73).
- On an answer: apply it, close the wait issue; GitHub then unblocks the feature issue.

## Remember
- Voyage: card on file (decision 7, 12-16), tier 1; ~62.5M of 200M used; stop at 150M.
- Docker on Rúben's Mac: start only when needed; the CTO quits it when no engineer needs it.
- Rúben's server commands: "on the server: `ssh server` first". CTO has sudo only for the ops script.
- Local DB: Docker `jobs-rag-db-1`, port 55432. Review cheaply: `--stat`, 🔴 files only.
