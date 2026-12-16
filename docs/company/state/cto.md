# CTO state (2026-12-15, afternoon: full corpus crawled, embedding)

## In flight
- **11c embed run** on the server: run 10 since 12-16 10:37 UTC at 300 RPM / 1M TPM (Voyage card, tier 1;
  ~60k tokens/min), ETA ~12-17 02:00 UTC. Runs 8 (power loss, 101,300) and 9 (9,176,073) before it.
[line removed before the repo went public]
  (also `runs`, `counts`, `size`, `stats`; `run-stop embed-full`; rerun `embed-full` resumes).
  57,536 jobs, 486,137 chunks, DB 1.3 GB before vectors, DB cap 2 GB.
- **PR 10k** merged 12-15 (#95); #91 is needs-acceptance (CPO, two phones).
- **6b labelling:** Rúben has the page (`fixtures/real/eval-labelling.html`, 650 judgements, two
  sittings). On his export → `eval/gold-real-labels.json` → 6b part 2: score text/vector/hybrid and
  the variants, pick the common-word rule, save rows (needs `/eval` to tell variant rows apart).

## Next, after the embed ends
- Log the run's real tokens (Voyage running total; stop at 150 M).
- Turn on the daily crawler (`--profile schedule`; needs `CRAWL_DAILY_MAX_TOKENS` in the server `.env`
  and a `crawler-up` subcommand in the ops script, which Rúben installs) and the GitHub alarm.
- 11c measurements at full size: p95 of the 31 gold queries at the service and from Vercel; the
  count stage; a read of country tags on a sample; spec §13–14 numbers.
- Automate the server code deploy (`git archive main | ssh server tar -x …`, then `up`).

## Waiting on Rúben
- Labelling (~2.7–3.6 h). The Ashby note about a week before launch (decision 1).

## Remember
- Rúben's server commands: always say "on the server: `ssh server` first" (he ran one on his Mac once).
- Sourcing `.env` for a key-bearing command: Rúben approved it in chat on 12-15; the classifier
  refuses without that.
- The CPO/designer worktree `../jobs-rag-91-design` is theirs; leave it.
- Local DB: Docker `jobs-rag-db-1`, port 55432; never touch `jobsrag`'s public tables in tests.
- Watch: flaky `redact.test.ts` / `search/client.test.ts` under load.
- Review cheaply: `gh pr diff --stat`, 🔴 files only; break a guard, confirm a test fails.
