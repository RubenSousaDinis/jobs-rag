# The software factory

This repo is built by a small team of AI agents, with one human deciding what gets built. This page
explains how it's set up, so you can copy it or argue with it. What actually happened (rejections,
escalations, cost) is in [factory-log.md](company/factory-log.md).

**Since 2026-12-14 the team comes from the `software-factory` plugin (v0.3.0)**, not from files in
this repo. Three leaders (CPO, CTO, CMO) run as main sessions on Opus and lead a designer and three
engineers. The rules are in [`CLAUDE.md`](../CLAUDE.md). The rest of this page describes the setup
from 2026-12-12 to 2026-12-14, and the log entry of 2026-12-14 explains why it changed: Fable reached
its weekly cap in two days.

## The team

```
              Rúben (CEO, human)
                     │  decisions, unblocking
                     ▼
              CTO (Fable, high) ── main Claude Code session
     ┌─────────────┬─┴───────────┬──────────────┐
     ▼             ▼             ▼              ▼
  Designer     Frontend       Backend          AI
 (Fable, high) (Opus, medium) (Opus, medium)  (Opus, medium)
  mocks         UI             crawler, API    retrieval, eval, LLM
```

Each role was a file in `.claude/agents/` (deleted on 2026-12-14), and the rules everyone follows are in
[`CLAUDE.md`](../CLAUDE.md).

## How a task flows

1. The CTO picks the next PR from [plan.md](plan.md) and writes a brief: goal, acceptance criteria,
   files to read, what's out of scope, and the evidence it will require.
2. One agent takes it, in its own git worktree and branch, so parallel work doesn't collide.
3. The agent opens a PR in a fixed format: what and why, a risk map, decisions, evidence, how to check
   it, and the lesson.
4. The CTO reviews by risk (🔴 line by line, 🟡 diff and tests, 🟢 skim) and checks the evidence itself
   where it can. No proof, no merge: the PR goes back to the same agent, which still has its context.
5. The CTO merges and logs it. The human hears about it only if it needs a decision.

## Why these choices

- **The CTO is the main session, not a subagent.** In Claude Code, only the main session can start
  other agents, so whoever hands out work has to be the session the human talks to.
- **Stronger model where judgment matters, faster one where the brief is clear.** Review, planning and
  design are open-ended (Fable, high effort). Implementation against a written brief and acceptance
  criteria is well-scoped (Opus, medium effort).
- **Evidence is the merge bar, not trust.** Agents write confident summaries whether or not the code
  works. The CTO merges on commands and their output, screenshots and eval rows, not on claims.
- **One task per agent, one PR per task.** Small PRs are reviewable; parallel agents on the same files
  are not.
- **Everything is free.** Claude Code runs on a subscription, the app's API calls on included credits,
  and hosting on free tiers. The cap is in CLAUDE.md, and the agents must escalate instead of upgrading.

## Run it yourself

```bash
cd jobs-rag
claude --agent software-factory:cto   # or cpo, cmo
```

Then talk to the CTO: "what's next?", "start PR 3", "why was PR 5 rejected?".
