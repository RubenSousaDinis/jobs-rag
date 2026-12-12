# The software factory

This repo is built by a small team of AI agents, with one human deciding what gets built. This page
explains how it's set up, so you can copy it or argue with it. What actually happened (rejections,
escalations, cost) is in [factory-log.md](factory-log.md).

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

Each role is a file in [`.claude/agents/`](../.claude/agents/), and the rules everyone follows are in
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
claude --agent cto
```

Then talk to the CTO: "what's next?", "start PR 3", "why was PR 5 rejected?".
