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

## 2026-12-12: PR 1, scaffold and schema (GitHub #2)

- **Agent:** backend-engineer. **Review rounds:** 1, merged on the first.
- **Why it passed:** the CTO re-ran migrate, the 32 tests, typecheck, lint, the schema drift check and
  the `fixtures/real/` check on the PR's commit, and ticked every table and index against spec §4.
- **What went wrong on the way (from the PR):** vitest 4 pulls Vite 8, whose native binding needs
  Node 22.12; on this machine's Node 22.11 pnpm skipped it silently and vitest crashed at startup.
  The fix was older versions (vitest 3, eslint 9, TypeScript 5.9). drizzle-kit exits 0 even when it
  crashes, so the drift check reads its output instead of its exit code. The floating `pg17` image
  tag now ships pgvector 1.0.0, so the image is pinned to 0.8.7.
- **Carried forward:** `chunks` has no `employment_type` or `company_slug` for two of spec §8's
  filters (PR 5 decides: join or migration); production's pgvector version is unknown until PR 1b;
  the lesson template's tag links are unproven until lesson 01 renders.
- **Escalations:** none. **Spend:** $0 API, 0 Voyage tokens.
- **Wall clock:** ~21 min for the agent (98 tool calls, ~200k tokens), ~10 min of review.
- **Plan change after it:** PR 2 split into 2a (client, normalisers: backend) and 2b (synthetic
  corpus: AI engineer). One shared dev Postgres runs for all agents; tests make their own databases.

## 2026-12-12: PR 4a, chunking (GitHub #4)

- **Agent:** ai-engineer. **Review rounds:** 1, merged on the first. Tag `lesson-02`.
- **Why it passed:** the CTO re-ran the 143 tests, typecheck and lint, and diffed the ported chunker
  against the original with comments stripped: four lines differ, each a `!` this repo's TypeScript
  settings need. "Ported unchanged" held.
- **What went wrong on the way (from the PR):** the original's comments and test strings quoted the
  earlier project's private files; the agent rewrote them because this repo goes public. The agent
  changed a fixture after seeing a result (0% overlap on the long ad) and said so. A test expected
  one re-embedded chunk after an edit and got two: the planner was right, the test was wrong.
- **The CTO's brief was too loose in one place:** "a metadata-only change plans 0 embeddings" is
  only true for fields outside the facts chunk. The agent found it and tested both cases.
- **Finding that matters for storage (spec §0):** a chunk never crosses a heading, so short sections
  give short chunks (median 124–392 characters on the normal-length synthetic ads, against the
  ~1,300 the spec's estimate assumes). If real ads behave the same there are more chunks, vectors
  and embedding tokens per job than estimated. PR 4b measures it on the pilot before embedding.
- **Voyage, read from docs:** `voyage-4` accepts 256, 512, 1,024 and 2,048 dimensions and int8 or
  binary output. Whether the 200 M free tokens are per model is not stated (treated as shared).
  The terms say nothing about publishing embeddings (spec Q8 stays open).
- **Escalations:** none. **Spend:** $0 API, 0 Voyage tokens.
- **Wall clock:** ~14 min for the agent (64 tool calls, ~193k tokens), ~10 min of review.

## 2026-12-12: Design 07, search UI mocks (GitHub #5), round 1

- **Agent:** designer. ~39 min (97 tool calls, ~362k tokens). Two directions, A "Page" and B
  "Bench", every state at 360 and 1280 px, light and dark, with measured contrast and tap targets.
- **Sent back once:** 92 screenshots, 16 MB, in a repo meant to be cloned by learners. Asked for
  ~30 files and ~6 MB; the HTML and the script regenerate the rest.
- **The pick:** put to Rúben with the CTO's recommendation (A, plus B's per-card rank readout).

## 2026-12-12: Design 07, search UI mocks (GitHub #5), round 2: merged

- The designer cut the committed screenshots to 19 files and 4.4 MB and made the full set a
  `--all` flag writing to an ignored folder. ~6 more minutes (12 tool calls, ~97k tokens).
- **Lesson for the CTO's briefs:** the brief asked for screenshots of every state at two widths and
  two themes and set no size budget. The 16 MB was the brief's fault, not the designer's.

## 2026-12-12: PR 2a, Ashby client and normalisation (GitHub #7)

- **Agent:** backend-engineer. **Review rounds:** 1, merged on the first.
- **Why it passed:** the CTO re-ran the 429 tests, typecheck and lint, re-ran the coverage script on
  the 24 real boards (504 jobs) and got the PR's numbers, then hand-checked a deterministic sample:
  56 title → function/seniority rows (about 53 defensible) and 43 location rows.
- **What went wrong on the way (from the PR):** matching the bare word "manager" tagged 50 of 502
  jobs as people managers, most of them Product or Account Managers; the rule now needs a managing
  title (20 of 504). `isRemote: true` shows up on hybrid jobs, so `isRemote: false` is not read as
  on-site. The 25th and last allowed live request hit an empty board, so the probe evidence came
  from a saved response.
- **Real sample vs spec §13:** numeric salary 58% (spec 43%), workplace null 11% (spec 39%),
  seniority null 63% (spec 62%), not English 7% (spec ~6%). The sample is 24 boards and three big
  ones publish salaries, so the spec's 50-board numbers are not replaced.
- **Design consequence found in review:** `regions` only holds what a string says, so a region
  filter must expand to member countries at query time (now in spec §7).
- **Decided before any embedding:** the company name in chunk headings comes from a deterministic
  prettifier, never a hand-edited list (spec Q1), because it is part of every chunk hash.
- **Requests to Ashby:** 27 (25 boards, 1 unknown slug, 1 conditional), sequential, no 429.
- **Escalations:** none. **Spend:** $0 API, 0 Voyage tokens.
- **Wall clock:** ~25 min for the agent (130 tool calls, ~265k tokens), ~12 min of review.
