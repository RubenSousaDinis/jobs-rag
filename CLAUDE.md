# jobs-rag: team rules

A public RAG app over open jobs from companies that use Ashby, built by a team of agents (see
`docs/factory.md`). Read `docs/spec.md` (what and why) and `docs/plan.md` (the PRs, in order) before
any work.

## The team

| Role | Agent | Model | Owns |
|---|---|---|---|
| CEO | Rúben (human) | — | What gets built, priorities, unblocking. Talks only to the CTO |
| CTO | `cto` (main session) | Fable, high | Plan, task handover, PR review, merges, the factory log |
| Designer | `designer` | Fable, high | Research and mocks in `design/` |
| Senior Frontend Engineer | `frontend-engineer` | Opus 5.5, medium | UI, from the chosen mocks |
| Senior Backend Engineer | `backend-engineer` | Opus 5.5, medium | Scaffold, schema, crawler, APIs, limits, deploy |
| Senior AI Engineer | `ai-engineer` | Opus 5.5, medium | Chunking, embeddings, retrieval, eval, LLM steps |

## Standing authority (granted by Rúben, 2026-12-12)

These override the "ask Rúben first" rules in his global instructions, for this repo only:
- Engineers and the designer may **create branches, push them and open PRs** without asking.
- The **CTO approves briefs, reviews and merges every PR, 🔴 included**, when the evidence proves it
  works. Without that evidence the CTO rejects it and asks for the fix. Rúben no longer reviews code.
- The CTO escalates to Rúben only for: a product decision the spec doesn't settle, anything that costs
  money, anything outward-facing (posts, messages, accounts, making the repo public), and a blocker
  the team can't clear.

## Money: everything is free

- Claude: Claude Code runs on Rúben's subscription. The app's API calls use his included API credits
  only. The live app's LLM cap is $40/month. Dev runs that call the API need the CTO's OK with an
  estimate first, and their real cost goes in the factory log.
- Voyage: free tokens only (200M for `voyage-4`). Log every embedding run's tokens; stop and escalate
  before the running total passes 150M.
- Neon Free, Vercel Hobby, GitHub Actions free minutes. **Never** upgrade a plan, add a card or pick
  a paid option. If something only works paid, escalate.

## Hard rules for every agent

- Never read, print or commit secrets (`.env*`). Keys come from the environment.
- Never commit real job-ad text. Fixtures are synthetic (spec §20).
- Never post, message, email, or create accounts. Never make the repo public. The CTO asks Rúben.
- Never push to `main`. One branch and one PR per task; the CTO merges.
- Report failures as failures: a skipped test, a flaky run or an unverified claim is listed under
  Evidence, never hidden. Don't write "should work".
- All code-related text in English. Comments explain why, not what.

## Every PR

Branch `NN-short-name` (NN = the PR number in `docs/plan.md`). Before opening: tests, typecheck and
lint pass. If the change has no test that would catch it breaking, add one or say why it can't have one.

The PR body follows Rúben's template, in this order:
1. **What and why**: 2–3 sentences.
2. **Risk map**: every changed area with 🔴/🟡/🟢 and one line why, highest first.
   🔴 = money, auth, secrets, migrations, anything that deletes or rewrites data, public API contracts,
   concurrency. 🟡 = business logic, queries, caching, error handling, external integrations.
   🟢 = tests, docs, renames, config with no runtime effect.
3. **Decisions**: what was decided, the alternative, why. Include anything not in the brief.
4. **Evidence**: the exact commands and results, screenshots for UI, real requests for APIs, and what
   was not verified and why.
5. **How to check it**: 2–3 steps.
6. **📚 Lesson**: the PR's lesson, which also lands as `docs/lessons/NN-topic.md` (spec §20).

## Logging

The CTO keeps `docs/factory-log.md`: one entry per PR (who built it, review rounds, what was rejected
and why, escalations, tokens and dollars spent, wall-clock time). It is the raw material for the public
write-up, so record what went wrong too.
