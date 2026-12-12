# Factory log

One entry per PR, kept by the CTO. Raw material for the public write-up: record what went wrong too.

Format per entry: PR · agent · review rounds (and why each was rejected) · escalations to Rúben ·
API spend (Claude $, Voyage tokens) · wall-clock time · notes.

## 2026-12-12: setup

- Spec and plan written by a Fable agent from the vagas RAG exercise (`docs/spec.md`, `docs/plan.md`).
- Decisions from Rúben recorded in spec §0. The CTO's first open item: storage vs Neon Free's 1 GB.
- Team defined: CLAUDE.md, `.claude/agents/`, this log, `docs/factory.md`.

## 2026-12-12: kickoff

- Rúben started the build and allowed a self-hosted database as a fallback to Neon Free's 1 GB, with
  its details kept out of the repo (spec §0, decision 6). The storage decision stays open until the
  pilot is measured: by arithmetic, 256 dimensions alone don't reach 1 GB, because text is the larger half.
- Plan changes (plan.md, Status): hosting moved out of PR 1 into PR 1b; PR 4 split into 4a (pure
  code) and 4b (embeds and writes) so two engineers can work at once; the designer starts in parallel.
- Handed out: PR 1 to the backend engineer, Design 07 (search UI mocks) to the designer.
- Found on the way: the machine has no `VOYAGE_API_KEY` or `ANTHROPIC_API_KEY` in its environment.
  Nothing needs them before PR 4b. Asked Rúben.
- Spend: $0 API, 0 Voyage tokens.
