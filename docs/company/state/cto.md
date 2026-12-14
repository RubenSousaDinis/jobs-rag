# CTO state (2026-12-14, after the plugin migration)

## In flight
- **PR 10b (GitHub #64, `10b-match-real-calls`)**, round 2 with a plugin ai-engineer. Fix: 6 tests
  read the ambient env and fail under CI's `LLM_MODE=replay`. Merge `main` too. Merge once CI is green
  and the tests are shown to fail if replay leaks back in. The pricing was already reviewed line by
  line and agreed. Then label it `needs-acceptance`, if an issue exists by then.
- **Migration PR (`migrate-plugin`)**: plugin, CLAUDE.md merged, log + decisions in `docs/company/`.

## Next (no new PR until the migration PR merges)
- **PR 11c** (the real daily crawl run) carries 11b's bug: `MAX_AGE_HOURS=0` must always fail. Use
  `>=`, or treat 0 as "force", with a test against a fresh crawl.
- 11c also measures the crawler's memory in the container, tini → tsx SIGTERM, and the real daily
  tokens to set `CRAWL_DAILY_MAX_TOKENS`.
- **The CPO seeds** `docs/product/vision.md`, one PRD per open feature, and the issues with labels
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
- The old Fable session (pid 26684, Dec 12) still runs and holds 2 worktree locks. Rúben closes it.
- Running Voyage total: see the last embedding entry in the factory log. The stop is at 150M.
- Review cheaply: `gh pr diff --stat`, then 🔴 files only. Run the tests in a scratch worktree with
  `pnpm install --prefer-offline`.
