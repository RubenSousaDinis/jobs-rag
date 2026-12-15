# CTO state (2026-12-15, evening: deployed behind protection)

## In flight
- Deployed (factory log 2026-12-15): Vercel `jobs-rag` (protection `all`, lhr1, Node 22, five env
  vars), Neon migrated, server running db, service and tunnel. Ops:
[line removed before the repo went public]
  Code reaches the server by `git archive main | ssh server tar -x -C /srv/jobs-rag`,
  then `up`.
- Next: 11c (full crawl) needs Rúben's OK on ~84 M Voyage tokens and a raised DB memory cap. Also
  automate the server code deploy.
- Merged 2026-12-15: 11d, 13a, 10h, 10i, 10j. #70, #71 and #73 are needs-acceptance.
- The corpus dump for the machine is at ~/jobs-rag-deploy/corpus.dump (pilot, 4.70 M Voyage
  tokens spent).
- Asked Rúben: #70, the example match (rec: yes, build the invented-jobs fallback now), and the
  deployment session.

## Next
- **PR 11c** waits on the deployment session with Rúben (asked 2026-12-15). It must start by 2027-01-04,
  because the embedding run takes ~7 days. The alarm fix is done (11d).
- 11c also measures the crawler's memory in the container, tini → tsx SIGTERM, and the real daily
  tokens to set `CRAWL_DAILY_MAX_TOKENS`.
- **Always** run `gh issue list --state open`, not only ready-for-build. The CPO seeds `docs/product/vision.md`, one PRD per open feature, and the issues with labels
  (migrating.md steps 3–4). Until then the plan's PR list is the queue.
- **The CMO seeds** `docs/marketing/positioning.md`.
- **To the CPO:** PR 10b's experiments A (one block per sentence: cited text 112–131 chars instead of
  673–927, +$0.01 a match) and B (`CV:`/`Job:` labelled reasons, 30 of 30 labelled). Both need a
  frontend change to pay off.

## Waiting on Rúben (from the plan's status)
- The machine's capacity for PR 1b's production run; the Ashby note about a week before launch
  (`docs/company/decisions.md`, decision 1).

## Remember
- The local DB is Docker `jobs-rag-db-1`, port 55432. Throwaway DBs are named `jobsrag_cto_*`.
  Never touch `jobsrag`.
- The old Fable session (pid 26684, Dec 12) held 2 worktree locks (02b, a detached bridge). Remove both once it's closed.
- Watch (seen again in 11d, 1/2749, unnamed; ask briefs to name it): a flaky `redact.test.ts` / `search/client.test.ts` under load (seen once in 10b r2).
- Running Voyage total: see the last embedding entry in the factory log. The stop is at 150M.
- Review cheaply: `gh pr diff --stat`, then 🔴 files only. Run the tests in a scratch worktree with
  `pnpm install --prefer-offline`.
