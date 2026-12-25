# jobs-rag — build plan

Written 2026-12-12, re-planned the same day for goal 3 (the repo as a learning resource, spec §20). Specification: [spec.md](spec.md). Section numbers (§) point there.

## Brief

**Goal.** Ship a public, anonymous web app over open jobs from companies on Ashby: plain-words
search with editable filter chips, a "paste your CV" match with reasons cited from the ad, and a
retrieval eval on a public page. The repository is public at launch and teaches the build in
order. Acceptance: public URL live by **2027-01-15**; daily crawl green for 3 days running; eval
row for the shipped configuration on `/eval`; LLM spend capped at $40/month; no CV text stored
anywhere; a fresh clone runs lessons 01–07 with no keys; no real ad text anywhere in git history.

**Blocking questions.** Four, at the top of `docs/company/decisions.md` (Ashby posture, corpus scope, hosting and
spend, lessons vs the dates). PRs 1–2 don't depend on the answers; PR 3 onward assumes the defaults.

**Assumptions.** A1–A8 in spec.md §18. The plan checks each one at a named PR (column "Proves").

**Scope left out on purpose.** Chat follow-up, accounts, alerts, other ATSs, CV upload, rerank,
contextual retrieval (§2).

## Status (kept by the CTO)

Updated 2026-12-13.

| PR | Owner | State |
|---|---|---|
| 1 Scaffold and schema | backend-engineer | **Merged** 2026-12-12 (GitHub #2) |
| Design 07: search UI mocks (feeds PR 7) | designer | **Merged** 2026-12-12 (GitHub #5). Superseded by round 3 below; kept for comparison |
| 2a Ashby client and normalisation | backend-engineer | **Merged** 2026-12-12 (GitHub #7) |
| 4a Chunking | ai-engineer | **Merged** 2026-12-12 (GitHub #4), tag `lesson-02` |
| 2b Synthetic fixture corpus | ai-engineer | **Merged** 2026-12-12 (GitHub #10) |
| 3 Crawl, diff, delete | backend-engineer | **Merged** 2026-12-12 (GitHub #9), tag `lesson-01`. Pilot of 200 boards crawled into the local database |
| 4b Embed, the code | ai-engineer | **Merged** 2026-12-12 (GitHub #14) |
| 4c First embedding run | CTO (the run), then ai-engineer | **In progress.** Both keys arrived 2026-12-13. The pilot was re-fetched, then the run started at 22:06 UTC the same day: `voyage-4` at 512 dimensions is accepted (assumption A2), one batch of about 7,700 tokens a minute, about 5.2 M tokens **(E)**, about 11 hours. Then, for the AI engineer: fixture vectors committed (Voyage's terms on that read first), vector and hybrid rows on the fixture eval, `pnpm search:bench` on real vectors, the screenshots PR 7 left, lesson 03 |
| 8 Limits and budget | backend-engineer | **Merged** 2026-12-12 (GitHub #13), tag `lesson-09`, two review rounds |
| 5 Retrieval | ai-engineer | **Merged** 2026-12-12 (GitHub #17), two review rounds. Text mode measured on the pilot; the vector side only on stand-in vectors, so lessons 04–06 are drafts and untagged until 4c and the eval |
| Design 07, round 3 | designer | **Merged** 2026-12-12 (GitHub #20): Margin, Trace, Braid. **Picked 2026-12-13: Margin, with Trace's wrapping search box** (Rúben took the CTO's and designer's recommendation) |
| Design 07, final mock and handoff | designer | **Merged** 2026-12-13 (GitHub #32), one review round. `design/07-search/final/` and `design/07-search/handoff.md`; section 0 of the handoff holds the CTO's decisions on its open points |
| 5b Search service | backend-engineer | **Merged** 2026-12-12 (GitHub #19), two review rounds |
| 5c Matched passages in the result | ai-engineer | **Merged** 2026-12-13 (GitHub #22), one review round. Each card carries up to 5 matched passages with both ranks, the job's chunk total, department and location tags. The five new fields are optional in the schema until the service and the app are both deployed. What the screens still lacked is PR 5e |
| 2c Location fix and `crawl --refetch` | backend-engineer | **Merged** 2026-12-13 (GitHub #23), three review rounds. A place name that contains a country's name ("Jersey City, NJ") no longer gets that country. `pnpm crawl --refetch` sends no ETag, so a normaliser fix reaches stored rows through the normal diff; a tags-only fix embeds nothing. No migration and no `pnpm renormalise` (see below). **Not yet run on the pilot:** the CTO runs it once, right before PR 4c's embedding run, so the pilot's numbers move only once |
| 6a Eval harness on the synthetic corpus | ai-engineer | **Merged** 2026-12-13 (GitHub #25), one review round. `pnpm eval --corpus fixture`: 30 gold queries, labelled from the corpus before any run, through the production `search()`; recall@10, hit@10, MRR; a CI gate on fixture recall. First row, text mode: recall@10 94.7% **(M)**. Vector and hybrid rows wait for fixture vectors and for the gold queries' own vectors (PR 4c writes both) |
| 5e The fields the search screens show | ai-engineer | **Merged** 2026-12-13 (GitHub #34), one review round. Corpus totals, chunk counts and the typed words per term, the no-salary count, a date and an apply link per copy, and `GET /v1/corpus` for the home page. All optional in the app's schema. Ranking unchanged: 53 of 53 pilot queries identical to main, the fixture eval prints the saved row **(M)**. The median search is 0.4 ms slower on the pilot **(M)** |
| 5f A tie order that does not depend on the build | ai-engineer | **In review** (GitHub #60), sent back in round 1 for a comment, the saved row's commit and an entry in `eval/tried.ts`. Text search breaks ties by position, job and hash instead of chunk id. Kept although the fixture's text row goes from 98.2% to 96.5% recall@10 (one answer from rank 8 to 11) |
| 7 Search UI, no LLM | frontend-engineer | **Merged** 2026-12-13 (GitHub #36), two review rounds. Home and results pages from the handoff, every state of its section 6, the address as the search's only state, results in the first response without JavaScript, the search limit asked before the embedding (a refusal means words only). Built pages measure the same as the mock **(M)**. Runs locally only: the private URL (M3) waits for PR 1b. Lesson 08 is a draft, untagged until real vectors (PR 4c), like 04–06 |
| 5d Common words inside a filtered search | ai-engineer | **Merged** 2026-12-13 (GitHub #27), one review round. In text mode, when the filters pass at most 50 jobs and the kept words found fewer of them, the dropped words get a second pass ranked after the first. Fixture recall@10 94.7% → 98.2% **(M)**, row saved 2026-12-13 by `pnpm eval --corpus fixture --save`, run by name |
| 6b Eval on the real snapshot | ai-engineer, with ~2 hours of Rúben's labelling | After PR 4c. The rest of PR 6: the snapshot, the pooled gold set, vector and hybrid rows, grouping and dimension variants, the near-copies decision, and a second fixture series of harder by-meaning queries (on this corpus text search finds the right company through its about section, so the first series does not separate text from vectors). **Must also settle the common-word rule for job titles, before PR 11** (see below) |
| 6d The first real row on /eval, and 512 vs 256 | ai-engineer | **Merged** 2026-12-20 (GitHub #191), two review rounds. Slim set (15 questions, CEO's 71 grades, #188), hybrid at the deployed 256 dims: right in the top 5 49.3% (a floor: 22 of 71 cards ungraded, up to 78.7%), hit@5 80.0%, MRR 0.741 **(M)**. Same run at 512: 68.0%, 93.3%, 0.817 (6 ungraded). Round 1 rejected: /eval didn't say the number is a floor. Eval-only 512/256 switch in search.ts (production default unchanged); one 25 MB HNSW index in the pilot's schema `eval`. 256 vs 512 not settled until #192's 28 cards are graded |
| 6e Grade the cards the slim round never asked for | ai-engineer | **Merged** 2026-12-25 (#105, issue #56), two review rounds. The CEO grades in #108; the re-run is 6f (#109). `pnpm eval:pool --ungraded` writes a blind page for the ungraded cards in hybrid's top 5 at 256 and at 512 dims: **27 cards (M)**, not the issue's 28 (cards both sizes show were counted twice, and the ranking has changed since). `--check` proves an export is complete and keeps the 71 old grades. The split per size waits for the grades. Then 256 vs 512 is re-run ($0) |
| 9a Query → filters, without a key | ai-engineer | **Merged** 2026-12-13 (GitHub #29), two review rounds. `parseQuery`: the request for `claude-haiku-5-5`, the prompt, validation against the closed lists, mapping to the search's filters, the cache (`query_cache.parsed` in the app database, spec §14), a typed fallback for every failure, all through `callClaude` with a fake client. Nothing about the real model is proven |
| 9b Query → filters, the real calls | ai-engineer | **Merged** 2026-12-14 (GitHub #55), two review rounds. `@anthropic-ai/sdk` behind one file; `parseClientFromEnv` gives the real client with a key, the replay reader with `LLM_MODE=replay` (64 recorded answers, CI runs on them), nothing otherwise. Measured: structured output accepted (A5), about $0.0004 a parse, p50 1.33 s, p95 1.85 s (A5's 1.5 s not met, accepted), filter eval 269 of 270 fields. Spent $0.0768 |
| Design 10: CV match screens, and the search page with parsed filters | designer | **Merged** 2026-12-13 (GitHub #39), two review rounds. One design in the Margin system: 46 views, `design/10-match/handoff.md` with every state's exact words, a slot table and a worst-case view. Round 1 added the endings the real match type has (the CV could not be read, a fault of ours, the answer cut off, the budget running out between the two calls, what was removed) and a list of the jobs at the top of the result. Section 9 holds the CTO's decisions |
| 10a CV match, without a key | ai-engineer | **Merged** 2026-12-13 (GitHub #38), two review rounds. `matchCv`: guard and redaction, the `cv_match` limit, a Haiku profile, three searches with the cache off, fusion to 8 jobs (at most 2 per company), an Opus answer request built from `search_result` blocks with citations and server-side fallbacks, and the answer's reader. Never throws; every ending is a typed value. Fake client only: nothing about the real models is proven. Lesson 11 is a draft |
| 10b CV match, the real calls | ai-engineer | **Merged** 2026-12-14 (GitHub #64), two rounds: round 1 was sent back because CI was red (6 tests read the ambient `LLM_MODE`). Pricing agreed, `max_tokens` stays at 8,000, experiments A and B go to the CPO. Brief: The CTO's OK: up to 20 matches and $4.00, stop after the first answered match if it costs more than $0.18 or takes more than 40 s; no Voyage call (the fixture corpus in a throwaway database). The real client behind `matchClientFromEnv`, the checklist carried from 10a confirmed by real calls, five matches measured against A6, the two experiments Design 10 asked for, one recorded match for replay, lesson 11's numbers |
| 10f The match test that demanded an excerpt per job | ai-engineer | **Merged** 2026-12-14 (GitHub #57), one review round. Tests and one lesson paragraph. A job found by its facts sentence alone has no excerpts, legitimately; which chunks match differs per build of the test database (two crawl workers hand out chunk ids in a different order, and the stand-in vectors are seeded by id), so the old test failed in about 1 build in 18 |
| 10g The facts-only test on every build | ai-engineer | **Merged** 2026-12-14 (GitHub #61), one review round. PR 10f's new test took its target from whichever search answered first, and the fused result dropped that job in 3 of 10 builds. The target now comes from a plain match's result. 20 of 20 fresh builds pass |
| 11a What a run spends | backend-engineer | **Merged** 2026-12-14 (GitHub #59), two review rounds. A crawl records its tokens as each board is charged (a killed crawl keeps them), `VOYAGE_TOKEN_CEILING` is required by every crawl or `pnpm embed` that would embed and is compared with the sum in `crawl_runs`, the run row carries `kind` and `ceiling_reached` (migration 0001, additive). The ceiling is a lower bound: query embeddings are recorded nowhere |
| 11b The daily crawl and its alarm | backend-engineer | **Merged** 2026-12-14 (GitHub #63), one review round. Carried to 11c: `MAX_AGE_HOURS=0` must always fail. Brief: A crawler service in the compose file, off by default, with a required daily token cap; health details behind their own secret and counting crawl rows only; a GitHub Actions alarm twice a day that downloads no code and prints neither URL nor secret; the written steps |
| 11d The forced alarm check | backend-engineer | **Merged** 2026-12-15 (GitHub #75), one review round. `MAX_AGE_HOURS=0` always fails with its own reason (the service rounds a fresh crawl's age to 0, so `>` passed it). Split from 11c, which waits on the deployment |
| 11c The full crawl on the machine | CTO with Rúben | After the deployment and 11b: the first full crawl, the ~7-day embedding run, the measurements at full size (the rest of PR 11 as first planned). Starts by 2027-01-04. **Waits on the deployment session with Rúben** (asked 2026-12-15) |
| 10c The match route | backend-engineer | **Merged** 2026-12-13 (GitHub #41), two review rounds. `POST /api/match` answers with one line per step as it ends and one outcome line; the outcome carries `counted`, `limit` (matches used, and when they come back) and `timings`; the budget is read before the day's match is taken; one wire schema the page reads. No model client until 10b, so the built route answers "unavailable" today. No page |
| 9c The search page with parsed filters (UI) | frontend-engineer | **Merged** 2026-12-13 (GitHub #43), two review rounds. An address without `f` is a sentence to read; the chips the model set carry a square; "Not filtered", the notices of every failure, the panel's reading section. The sentence reader got its own rate limit (30 an hour per address), asked after the cache and before the model. With no model client the page is exactly PR 7's, so nothing changes for a visitor until PR 9b. Parse outcomes come through the test-states flag, which is off on Vercel's production deployment |
| 10d The match page (UI) | frontend-engineer | **Merged** 2026-12-13 (GitHub #45), two review rounds. `/match`: the form with what happens to the CV said before sending, the wait with its three steps, the result with every reason tied to a passage, and each refusal and failure in the handoff's words, including whether the attempt counted. The CV lives in the page's memory only: one request carries it, nothing stores it **(M, in a browser)**. The links to `/match` show only when a match client is configured, so nothing changes for a visitor until PR 10b. Every ending comes through the test-states flag, which is off on Vercel's production deployment. Lesson 11 stays a draft |
| Design 12: the eval and about pages (feeds PR 12) | designer | **Merged** 2026-12-13 (GitHub #48), two review rounds. `design/12-eval-about/`: one mock in the Margin system and a handoff that names the fields the saved eval row gains, a module for the "what didn't work" entries and one for the site's facts (takedown address, who runs it, retention wordings: all unset today). Review found two sentences on `/about` that said less or more than the code does |
| 1b Hosting | backend-engineer (the repository side), then CTO with Rúben (the deployment) | **Repository side merged** 2026-12-13 (GitHub #47), two review rounds: `APP_DATABASE_URL` for the limits and usage tables, `pnpm db:migrate --app`, memory limits on the compose file, the deployment checklist in `deploy/README.md`, the two measurement scripts. Rehearsed on one machine with two databases. **The deployment waits on Rúben:** the Vercel project, the Neon project, the tunnel on his machine. The machine's capacity is answered: go, with the database capped at about 2 GB of memory |
| 10e The match page's focus test | frontend-engineer | **Merged** 2026-12-13 (GitHub #49), one review round. The focus move ran after paint, so a test could read the focused element too early: it failed CI on main and on two unrelated PRs. Now a layout effect, and the seven tests wait for the focus |
| 12a The saved eval row carries what `/eval` shows | ai-engineer | **Merged** 2026-12-13 (GitHub #51), two review rounds. Per-query ranks, the worked example (fixture rows only, refused on any other corpus by the save and by the reader) and corpus counts on the saved row; `eval/results.ts`, the one reader the page imports; `eval/tried.ts`. One new run saved: the same three numbers as before, to the last digit |
| 12b The `/about` page | frontend-engineer | **Merged** 2026-12-13 (GitHub #52), two review rounds. Static, with the footer link on every page. Every site fact is unset, so it ships its fallback words. Three of the handoff's sentences corrected against the code |
| 12c The `/eval` page | frontend-engineer | **Merged** 2026-12-14 (GitHub #54), two review rounds. `/eval`, static, from `eval/results.json` (imported, checked by 12a's `parseResultRows`), the gold file and `eval/tried.ts`: the headline numbers with the count behind each, every question's ranks on a strip, what moved since the run before, the worked example, what was tried. Header, footer and `/about` link to it |

Changes to the plan as first written, and why:

- **PR 1 lost its hosting items** (protected Vercel deploy, Neon branches). They are now **PR 1b**.
  Rúben allowed a self-hosted database as a fallback (`docs/company/decisions.md`, decision 6), so no Neon project is
  created until the pilot's sizes are measured. PRs 1–6 run on the local Docker Postgres.
- **PR 4 is split in two** so the AI engineer can start while the backend engineer builds PRs 2–3.
  4a is pure code (no database rows, no spend); 4b needs the pilot data and the fixture corpus.
- **PR 2 is split in two.** 2a is the client and the normalisers (backend engineer). 2b is the
  ~200-ad synthetic corpus, moved to the AI engineer: its awkward cases exist for retrieval and the
  fixture eval, and it validates against the zod schema 2a exports.
- **PR 3 writes chunks too, and PR 4b shrinks.** The description text lives only in `chunks`, and an
  unchanged board answers `304` with no body, so a crawl that stored jobs without chunks would force
  a full refetch later. PR 3 plans and writes chunks (4a's planner is merged) with the embedder as an
  injected dependency: with none, chunks are stored with a null vector and text search works. PR 4b
  wires the real Voyage client, adds the backfill, `term_stats`, the fixture embeddings and
  `pnpm dev:setup`. The pilot's text-side sizes arrive with PR 3, a PR earlier than planned.
- **The designer starts now**, in parallel, so the mocks are chosen before PR 7 starts.
- **PR 4b is split again, into 4b and 4c.** There is no Voyage key yet. 4b is every line of code,
  proven with a fake: the crawl's real embedder, the `pnpm embed` backfill with a token cap,
  `term_stats`, the fixture-vector format and `pnpm dev:setup`. 4c is the first real run, the
  committed fixture vectors and lesson 03, one command once the key exists.
- **PR 8 is pulled forward** while 4c waits: limits and budget depend on nothing after PR 1.
- **PR 5 starts before 4c**, for the same reason. The query embedder is injected, so text search is
  proven on real data now and the vector side on synthetic vectors; the real-vector numbers and the
  lesson tags follow the first embedding run.
- **Voyage's rate limit, not its token allowance, sets the pace (PR 4b).** Without a payment method
  the limits are about 3 requests and 10k tokens a minute (vagas' measurement; Voyage's page gives
  no figure for that tier): ~10 hours for the pilot, ~7 days for the full corpus. With one, the
  page says 2,000 requests and 8M tokens a minute, and that the free tokens still apply. Adding a
  card is Rúben's call. PR 11's daily crawl also spends from the one-time allowance and needs a
  measured daily cap.
- **Rúben's decisions of 2026-12-12 (`docs/company/decisions.md`, decisions 7 and 8):** Voyage stays on the free tier
  with no card, and the app runs on Vercel. With the corpus database self-hosted, that adds a
  piece nobody planned: a search service next to the database (new **PR 5b**), a second, tiny
  database for limits and usage that Vercel can reach, and a crawl that no longer runs on GitHub
  Actions. PR 1b grows from 0.25 to 0.75 days and 5b adds 1: ~1.5 days, taken from the 4.5 spare
  weekdays before launch.
- **The embedding calendar now drives the order.** ~7 days of continuous running for the full
  corpus means PR 11's run starts by **Mon 2027-01-04** to be done for M6 (01-13). Before it
  starts: the production database is up (PR 1b), and every rule that changes a chunk hash is
  frozen (PR 6 decides sibling packing and the bold-line rule on the eval). There is no second
  pass: neither the calendar nor the token allowance has room for one.
- **PR 5's open numbers move to 4c and PR 6.** With no real vectors yet, four choices rest on
  stand-ins: the exact-scan threshold (5,000 candidates), the depth (200 chunks a side), the two
  raised HNSW caps, and best-chunk scoring. 4c re-runs `pnpm search:bench` on real vectors; PR 6
  decides the rest on the gold set.
- **Near-copies go to PR 6 (found in PR 5).** `dedupe_key` collapses 61 groups on the pilot, but
  176 groups are the same company and title with slightly different text, and for one query one
  board's per-country posts filled 18 of 20 cards. PR 6 measures two fixes on the gold set and
  picks: a key without the description text, or a cap on cards per company when no company
  filter is set.
- **Two small PRs nobody planned, 5c and 2c (after PR 5 and design round 3).** 5c adds each job's
  matched passages to the search result, which all three new designs need and the result lacked.
  2c fixes a location bug and gives a normaliser fix a way to reach stored rows. It was planned as
  `pnpm renormalise`, a recompute from the database, and that was wrong: location tags also come
  from the address country and the secondary locations, which are not stored, and a recompute
  would have deleted a country from 56% of the pilot's jobs **(M)**. The engineer measured that and
  stopped. The fix goes through the crawl instead: `pnpm crawl --refetch` sends no ETag, and the
  normal diff does the rest. No migration. About half a day each.
- **PR 6 split into 6a and 6b (2026-12-13).** The harness, the fixture gold set and the CI gate need
  no key and no labelling, so they were built while 4c waits. 6a's first run found a search bug
  (PR 5d) before any real vector existed.
- **The common-word rule does not fit job titles (found 2026-12-13, measured on the pilot).** The job
  title is in every chunk's heading, so title words are common by construction: "engineer" is in
  40% of chunks, "manager" 36%, "product" 33% **(M)**. Two effects:
  - "software engineer", "product manager" and "senior product designer" are made only of common
    words, so all are kept and the text side ranks 16–40% of the corpus: 50–90 ms on the pilot
    **(M)**, about a second at full size **(E)**. Eight common words take 225 ms **(M)**.
  - "data engineer remote" searches for "remote" alone, and "customer success manager" for
    "success" alone: the words that name the role are the ones dropped.
  It is not fixed blind: any fix changes the ranking of the most typical queries, and there is no
  real gold set yet to say whether it got better. PR 6b measures the candidates (frequency counted
  per job instead of per chunk; all words required first, any word as the fallback) on the real
  gold set, in text and hybrid. PR 11 does not start before that.
- **Found while reviewing PR 5e (2026-12-13), for PR 6b's list:** Postgres' text parser reads
  "UX/UI" and "ML/AI" as one file-path token, in ads and in queries alike, so "UX/UI designer"
  does not match an ad that says "UX designer" by words. And `typed` ("in the order typed") has no
  test for a word typed twice around another form of its stem.
- **Read-only access to the pilot (corrected 2026-12-13).** `PGOPTIONS` does nothing for scripts
  that use postgres.js; only psql honours it. A script that must not write to the pilot appends
  `?default_transaction_read_only=on` to the database URL and prints
  `show default_transaction_read_only` before it does anything else.
- **`pnpm eval` in agent worktrees (answered 2026-12-13).** An agent isolated in its own worktree
  has a check that reads the bare word `eval` in a command as the shell's `eval` and refuses the
  command ("runs a string through eval, which can't be verified to stay inside the worktree").
  `pnpm eval …` and `ls eval` are refused; `grep … eval/run.ts` and
  `pnpm exec tsx scripts/eval.ts --corpus fixture` run **(M, one test agent)**. It is not a
  permission setting, so no rule lifts it. **Agents run the eval by its file:
  `pnpm exec tsx scripts/eval.ts …`**, and write paths under `eval/` with a file name. `pnpm eval`
  stays the public name. Every brief that needs the eval says so.
- **Carried from PR 7 (2026-12-13):**
  - *Before launch (PR 13's checklist):* Firefox and Safari; a screen reader (the status lines are
    inserted together with their text, which some readers do not announce); a larger default font
    size; typing with a real input method on a device.
  - *PR 1b:* the pages against the remote search service over HTTP, and `x-real-ip` as Vercel sets
    it. A server without `IP_HASH_SECRET` shows every search as "paused" (the limiter fails closed,
    the search degrades to words only): the deploy checklist sets the secret first.
  - *PR 4c:* regenerate the `results`, `explain` and `results-meaning` screenshots on real vectors.
    `lesson-08` doesn't wait for them: it is tagged on PR 7's merge (`docs/lessons/tags.json`).
  - *PR 6b's list:* the page tells the job's facts passage from the ad by its section name and its
    opening sentence (handoff section 0, item 8). A field on the passage saying who wrote it would
    be sturdier; add it when the chunk rule is next touched.
  - *Rule for UI PRs:* commit only the screenshots of views the PR changed. A full set is 8 MB.
- **PR 9 split into 9a and 9b (2026-12-13)**, as PR 4 was: 9a is the code with a fake client, 9b the
  real calls once the Anthropic key exists.
- **PR 10 split into 10a and 10b (2026-12-13)**, for the same reason.
- **Carried from PR 10a (2026-12-13):**
  - *PR 10b's checklist, none of it confirmed by a real call:* the default fallback targets of
    `claude-opus-5-5` and their prices; `betas` sent through the SDK's beta client; a non-streaming
    request with `max_tokens` 8,000 against the SDK's long-request check; whether an HTTP error is
    billed; the hand-written response types against the SDK's; Haiku 5.5 accepting the profile
    request; how `usage.iterations` reports an attempt that was refused and not billed.
  - *The reservation against the $2 day.* An answer reserves $0.60 (6,000-character CV) to $1.28
    (15,000 characters that all need escaping) **(M, by the tests)**, against the spec's ~$0.10
    **(E)**: every byte counted as a token, every output token up to `max_tokens`, and a fallback on
    top. Nothing overspends. But once about $1.10 is really spent in a day, a long CV gets its jobs
    without reasons, and only about two answers can be in flight at once. 10b measures real input
    and output tokens on its five runs, then decides `max_tokens` (8,000 looks high for eight short
    sections) and whether the free token-count call is worth making before the reservation.
  - *Two experiments for 10b, both asked for by Design 10:* each passage sent as one block per
    sentence, so a citation is the sentence that backs the claim and not a passage of up to 1,500
    characters; and a labelled-line convention (`CV:` / `Job:`) for reasons, so the page can set the
    visitor's fact beside the ad's. Each is kept only if the five real runs parse; the page works
    without either.
  - *PR 9b decides which string the search gets* after a sentence is read: the whole sentence (today),
    the model's `semanticQuery`, or that plus its `keywords`. Measured on the filter eval; the search
    request gains a field only if the measurement asks for one.
  - *PR 1b:* whether the deploy target lets a function run 85 s (`MATCH_WORST_CASE_MS`), and what
    it does with a function whose client has left (10c lets a cancelled match finish, so it is
    settled at its real cost and not at the reserved worst case).
  - *The search service must not log request bodies* (PR 1b's checklist): the three phrases drafted
    from a CV pass through it with the cache off.
  - *Decided, CTO:* a match is counted when it starts, and nothing runs ahead of the limiter but
    the guard and a read of the budget. "No job passes these filters" therefore uses one of the
    day's three, and the page says so (Design 10, open question 6). Revisit with real use.
  - *Before the repository goes public (PR 13's checklist):* the licence texts of the fonts
    embedded in the design mocks; verify or remove the links in `design/*-research.md`, which were
    written from memory.
  - *Rule for reviews:* a guard that runs before the rate limit is timed on hostile input, not
    only tested for what it removes.
- **PR 1b split in two (2026-12-13).** Everything that lives in the repository was built and
  rehearsed while the account steps wait on Rúben; the deployment is a checklist run with him.
- **Carried from PR 1b (2026-12-13):**
  - *The machine's capacity, answered.* Disk is ample. Memory is the tight side: the machine runs
    other things, so the database gets a hard limit of about 2 GB (the compose file's default), not
    the 3–4 GB first asked for. The limit covers the page cache too, and a cold read from its disks
    is slow, so **the first search after a restart may be slow**. PR 11 measures a cold search at full
    size under that limit and decides whether the service warms the vector index when it starts.
    The switch rule stands: a cold first search over 3 s at p95 means a third of the boards (spec
    §0).
  - *To prove on the first deployment, none of it measured yet:* a request with a forged
    forwarding header is counted against the real address; `pnpm measure:hop` (20 searches) and
    `pnpm measure:cold-limit --idle-minutes 10` (5 samples); the limiter's concurrency tests
    against Neon's pooled connection, which may not keep prepared statements; the service's image
    built and run by the compose file; an oversized body refused with 413 behind Vercel; which
    URLs Hobby's protection covers; whether a function may run 85 s (`MATCH_WORST_CASE_MS`).
  - *The match needs no new endpoint on the service* (read by the engineer): it sends its three
    phrases through the search endpoint with the cache off. To watch on the deployment: the
    service's limit on requests in flight, and the client's 5 s timeout.
  - *The tunnel is not in the repository and will not be.* The compose file publishes the service
    on the machine's loopback only; what carries it to a public hostname is a private file on the
    machine. Which product: open, with Rúben.
- **PR 12 split in three (2026-12-13):** 12a (the saved row and its reader, AI engineer), 12b
  (`/about`, frontend engineer), 12c (`/eval`, after both). 12a and 12b share no file.
- **Carried from Design 12 (2026-12-13):**
  - *Decided in review, for the build:* the search-box row on `/about` also says that the usage
    counters record that a search was read, and when, but not its text; "ranks 1 and 2" in the
    worked example are read from the saved row, never typed; the reader takes `corpus` and `mode`
    as strings, so a row PR 6b adds still renders.
  - *Corrected against the code while building 12b:* a usage row's time is stored to the
    millisecond, not the second, and the per-address windows for search and for reading a sentence
    are hourly, so `/about` says "rate limits", not "daily limits". Whether the time needs to be
    finer than a minute at all goes on PR 13's list.
  - *PR 13's list:* the crawler's User-Agent names `/about` (spec §5.6; today it is
    `jobs-rag/<version>`, and the page's paragraph follows the constant); the takedown route
    is a public GitHub issue, linked from `/about` (done in PR 7i; no address, CEO 2026-12-24); who runs the site, and the two
    providers' retention wordings (spec Q4).
  - *Not run by the designer:* the eval itself (its shell refuses the word), so 26 of the mock's
    30 per-question ranks are invented and say so. 12a's saved row replaces them.
- **Tests that failed once under load (2026-12-13), to diagnose, not to re-run:** in
  `src/lib/llm/match/match.test.ts`, "room for the profile but not the answer's worst case" and
  "the answer times out at the limit"; in `src/lib/limits/rate-limit.test.ts`, "refuses the
  1,501st parse" and the parse case of "global window full … rolled back". Each passes alone. All
  were seen while the embedding run loaded the shared local Postgres. Every brief now says:
  capture the full message before running anything again. The AI engineer takes the first two
  with 4c's follow-up, the backend engineer the others with PR 11.
- **How a key reaches a command (2026-12-13).** The keys are in an untracked `.env` in Rúben's
  main checkout. No agent reads it. One command form is allowed, by a rule Rúben added himself:
  `pnpm exec tsx --env-file=<that file> <script>`. A names-only check with another command was
  refused, and the CTO does not edit its own permission settings, asked or not.
- **Rules for reviews, added 2026-12-13:** a mutation that stops the file compiling is not a kill
  (the script marks it invalid); a test state that ends in the same words with or without the
  guarded line does not hold that line; a flaky failure is diagnosed before CI is re-run; a
  sentence a page says about stored data is checked against the column and the line that writes
  it, to its precision.
- **Carried from PRs 12a and 12b (2026-12-13):**
  - *PR 13's list:* `/about` says "this is everything it keeps" and names the two model providers
    and the search server, but not the companies that host the site and the app database, which
    see every request and keep their own logs. That row is written from the real deployment (what
    each logs, and for how long). Also: "once a day" on `/about` is true only once PR 11's schedule
    runs; and whether a usage row's time needs to be finer than a minute.
  - *The commit a saved row names* is the pull request's commit, which a squash merge leaves off
    `main` (`db524d0` and `f97a3a1` today). The label is honest and GitHub keeps such commits
    reachable. `/eval` shows it as text and never says it is on `main`.
  - *The typed figures in the first "what didn't work" entry* ("ranks 1 and 2", "0 of 2 → 2 of 2")
    stay typed: the two rows they describe were saved before ranks were. From `f97a3a1` on, what
    moved between two runs is computed.
  - *A threshold said in the present tense is tied to the code:* the entry's "10% of passages" is
    tested against `MAX_DF`. PR 6b may change that number; the test will say so.
  - *Rule for reviews:* a full-suite run's whole output goes to a file. The CTO twice kept only the
    tail, and twice could not say which test had failed once.
- **Voyage budget (E):** the pilot is 23.8 M characters of embedding input for 200 boards, so the
  full corpus is about 100 M tokens, half of the 200 M free allowance. One full pass fits; a second
  does not. Anything that changes chunk hashes (chunk rules, the heading, the company-name
  prettifier) must be settled before PR 11's full run.

## Milestones

| Date | Milestone | PRs | Lessons |
|---|---|---|---|
| Mon 2026-12-14 | Blocking questions answered; repo (private), Neon and Vercel projects created | — | |
| Fri 2026-12-18 | **M1: pilot data.** 200 boards crawled; synthetic fixture corpus; a fresh clone sets up with no keys | 1–3 | 01 |
| Wed 2026-12-30 | **M2: retrieval measured.** Pilot embedded; committed fixture embeddings; snapshot and fixture gold sets; first eval rows | 4–6 | 02–07 |
| 12-24 → 12-27, 12-31 → 01-01 | Off | | |
| Mon 2027-01-04 | The full crawl and the ~7-day embedding run start on the production database | 11 (first half) | |
| Tue 2027-01-05 | **M3: private search UI** with the "under the hood" panel | 7 | 08 draft |
| Thu 2027-01-07 | **M4: plain-words search.** Limits and budget in place, query → filters live | 8–9 | 09–10 drafts |
| Mon 2027-01-11 | **M5: CV match** on the private URL | 10 | 11 draft |
| Wed 2027-01-13 | **M6: full corpus.** All boards, daily schedule, eval and about pages | 11–12 | 12 draft |
| Fri 2027-01-15 | **M7: public launch.** App public, **repository public**, README final | 13 | 01–07 final |
| 01-16 → 01-25 | **Buffer**: slips first; then the edit pass on lessons 08–12; then the CV match panel | 15b | 08–12 final |
| Tue 2027-01-26 | Launch review: the CPO reports the vision's number and guardrails | | |
| After 01-26 | Citation-support eval, compare modes, lesson 13, appendix A, PRs 15–17 | 14–18 | 13, A |

### What goal 3 costs, honestly

All estimated, in working days.

| | Before goal 3 | With goal 3 |
|---|---|---|
| Work before launch (PRs 1–13) | ~13 | **~18** (17 in the PR table, with 5b and the larger 1b of 2026-12-12, + ~1 for Rúben's edit pass on lessons 01–07) |
| Weekdays available, 12-14 → 01-15 (holidays out) | 21 | 21 |
| Work placed in the buffer | 0 (buffer was slack + cuttables) | ~1.25 |
| Work after 01-26 | 0 | ~1 + PR 14 |

- **December is near full-time:** ~10 days of work in 11 weekdays (PRs 1–6 at 8.75, plus the edit pass on lessons 01–07).
- **January carries more than before:** the search UI moved out of December, so 01-04 → 01-15 holds
  ~6.75 days of work in 10 weekdays, next to the contract.
- **What moved:** M2 from 12-23 to 12-30; M3 from 12-30 to 01-05; M4 from 01-06 to 01-07. M5–M7 hold.
- **What no longer fits before 01-26:** the citation-support eval (PR 14) and its lesson. It was
  cuttable before; now it is expected to land after the Ashby window. The spec's plan for it stays.
- **What the buffer still protects:** the launch date. Lessons 08–12 take buffer days only after
  slips are absorbed. If the buffer is gone, they stay as drafts (marked "draft") past 01-26.

## The PRs

Risk levels follow `~/.claude/CLAUDE.md`: 🔴 read line by line, 🟡 read the diff and tests,
🟢 skim. Days are estimates.

| # | PR | Delivers | Risk | Days | Proves | Lesson |
|---|---|---|---|---|---|---|
| 1 | Scaffold and schema | Next.js 16, TypeScript, drizzle, vitest, pnpm, eslint, CI; migration 0001 with every table and index of §4; **README skeleton, `LICENSE` (MIT), `LICENSE-docs` (CC BY 4.0), `NOTICE`, Docker Postgres, the lesson template, the git-ignored `fixtures/real/` with its CI check** | 🟡 | 1 | — | — |
| 1b | Hosting | Protected Vercel deploy; the app database on Neon Free; the corpus database and the search service running on the self-hosted machine, reached through a tunnel; one real search end to end. No detail of that machine in the repo | 🔴 | 0.75 | A8, A4 (the hop) | — |
| 2a | Ashby client and normalisation | Typed, zod-validated board fetch (ETag, gzip, backoff); pure normalisers for salary, location, workplace, seniority, function; content hash | 🟡 | 1 | — | 01 (part) |
| 2b | Synthetic fixture corpus | **~200 ads, ~20 invented companies**, in the exact API shape, validated by 2a's schema, with the awkward cases of spec §20.3 | 🟢 | 1 | — | — |
| 2d | "Anywhere in France" is not Worldwide | #117: the normaliser gave the `Worldwide` tag for one word, so plain search showed "Anywhere in France" to everyone (69 of the pilot's 89 Worldwide jobs; 67 lose the tag, 2 name a place the tables don't have). Now the tag needs a location that really says anywhere; in doubt it stays. No migration: rows get it from `crawl --refetch`, which embeds nothing for it. The match keeps its own check until the server's rows are tagged again | 🟡 | 0.5 | 2a | 2d |
| 3 | Crawl, diff, delete | `pnpm tenants:sync`, `pnpm crawl`; insert/update/delete per board; `crawl_runs`; the 404 streak and the 20% delete guard | 🔴 | 1.5 | A1 (partly) | 01 |
| 4a | Chunking | HTML → markdown; vagas chunker, planner and Voyage client ported (Voyage behind a fake in tests); facts chunk; heading prefix | 🟡 | 0.5 | — | 02 |
| 4b | Embed | The crawl's embed step: embed only new hashes; vector reuse; `term_stats`; the pilot embedded; **committed fixture embeddings and `pnpm dev:setup`**; measured table and index sizes for the storage decision | 🟡 | 0.75 | A2 | 03 |
| 5 | Retrieval | Filters + vector + text + RRF + group by job; `pnpm search` CLI; strict iterative scan; exact-scan path for small candidate sets | 🟡 | 1 | A4 (pilot) | 04, 05, 06 |
| 5b | Search service | A small authenticated HTTP service around `search()`, the app-side client with an in-process fallback, a Dockerfile and a compose file with variable names only | 🔴 | 1 | — | — |
| 5o | Bench loads in the image | Bug #161: `pnpm search:bench --live` no longer imports test-support at startup (the dev-only `--scratch` loads it on demand), `--help` needs no database; a test walks the script's static imports against the image's dockerignore and `--prod` install | 🟡 | 0.2 | — | 5o |
| 5p | Container swappiness | Bug #162: `mem_swappiness: 1` on the self-hosted `db` and `service` (cgroup v1 gives each container its own swappiness, 60, and ignores the host's `vm.swappiness=1` from #158); not on `crawler`; a test reads the compose file and fails if either loses the key | 🟡 | 0.1 | — | 5p |
| 5q | Stale ads rank lower | #52 / PRD 008 (PR #86): in Most relevant, a card whose every retrieved copy is >180 days old ranks at fused score × 0.9, before the top-20 cut; missing dates never penalised. It failed the original bar (top 5: 51→50 of 57), so the CPO changed the bar after seeing the result: answers ≤180 days old, 45 of 51 before and after. The service reports the rule (`staleRule`) and the panel prints only what it reports. Merged; not deployed (#57) | 🔴 | 0.5 | — | 5q |
| 5r | Match survives a busy search service | Bug #179: each match search that comes back unavailable is retried once; the match fuses the searches that answered and says so; a match the service couldn't serve gives the address its slot back (`giveBackAddressSlot`, window from `resetsAt`). Merged (#183) | 🔴 | 0.5 | — | 5r |
| 5s | Embed step under one deadline | Bug #184: one 2 s deadline bounds the whole query-embed step (cache read cancelled in Postgres, Voyage aborted, cache write not awaited past it); timestamped service logs. Merged (#186), on the server 12-20 21:52 | 🟡 | 0.5 | — | 5s |
| 5t | Employment type on chunks | Bug #184 (CPO's 503 on a part-time search): migration 0006 copies `employment_type` onto `chunks` with a btree index (table rewrite backfill), so a rare value stops a per-chunk lookup into `jobs`; live bench gains a `rare` group. Merged (#203); server deploy waits on #204 | 🔴 | 0.5 | — | 5t |
| 5u | Containers come back on their own | Bug #210 (#204: after two Docker daemon restarts the stack stayed down 19 h and 12 h despite `restart: unless-stopped`): `deploy/self-hosted/ensure-up.sh`, run as root every 5 min, runs `up -d --no-build` when an expected service is down; hold file for maintenance; never builds, migrates or removes. Merged (#211); install on the server is the CTO chat's, with the CEO | 🟡 | 0.5 | — | 5u |
| 5af | The watchdog says why | Bug #96: log `docker info`'s own error, and find `docker` at `/usr/local/bin/docker` when the scheduler's PATH lacks it; a missing or unrunnable docker is an error (exit 1), not "daemon not ready". Merged (#98); the server's cause is still a hypothesis until the new copy is installed there (#24) | 🟡 | 0.2 | — | 05u (section) |
| 5ag | Place reads on the search service | #101 (PRD 009, #100): `includeUnknownLocation` filter (remote ads that name no place, off by default) and `POST /v1/residence`, the ad's passage that says where the person must live or may work from, by rules, for 1 to 8 job ids; the app's client gets `residence()`. Merged (#106), two review rounds. Nothing calls either until 10q; live only with a newer server image (#110) | 🔴 | 0.5 | — | 5ag |
| 5ah | Rank and count without most TOAST reads | #55: the text side compared every hit's out-of-line `hash` to drop duplicates, and location filters read out-of-line `countries`/`regions` row by row. On the 504k stand-in, 90 searches: text side 202 blocks at the median and 2,342 at most, now 0 and 384. Broad searches with `includeUnknownLocation` still read some: a CV match from Portugal, 1,384 blocks a query to 450; candidate count up to 2,945, now 0. Same ranking. Likely the server's cause too; its stage log after the deploy decides | 🟡 | 0.7 | — | 5ah |
| 5v | Deterministic timing tests | Bug #219 (CI flakes cost ~7 min reruns): the match-timeout fakes reject on an already-aborted signal, as fetch does; the 5h cap test bounds heap reads by cap + the slice's chunks (heap order, not timing). Merged (#221). The fast-path flake (`search-embed-deadline`) is unreproduced; its failure message now prints ranks; waits on #222 | 🟢 | 0.5 | — | 5v |
| 5w | Each chunk once in word search | Bug #27 (CI flake, a real ranking defect; PR #30): while a vacuum moves new rows out of the GIN pending list, a chunk is in two candidate tiers, came back twice and RRF counted it twice; `textQuery` now returns each chunk once; a throttled vacuum forces it in the test. Open: past the candidate cap, duplicates still take slots mid-vacuum and dead rows still shift the slice (up to 4 of 20 cards at 20% dead) | 🟡 | 0.5 | — | 5w |
| 5x | Stable stand-in vectors | Bug #31 (CI flake; PR #35): the fixture's stand-in vectors are seeded by `(job_id, hash)`, not by chunk id, so every build has the same neighbours; the hybrid rank test asserts fused order, not "nearest chunk first", which RRF never promised | 🟢 | 0.25 | — | 5x |
| 5y | Warm-up timeout test | Bug #36 (1 in 32 under load; PR #39): the test's own 1 ms limit cancelled `begin` or the lift itself. The limit is now 500 ms and the test waits until Postgres shows the warm-up blocked, then a control with the same limit must be cancelled. Test-only | 🟢 | 0.25 | — | 05v (section) |
| 5z | Profile outage not counted | #43 (the CPO's rule in #54; PR #44): a match whose profile call times out, errors or is refused by the budget gives the address its slot back; a CV the model refuses, or an unusable profile, still counts. The cancel notice no longer claims a count. Merged | 🔴 | 0.5 | — | 5z |
| 5aa | Tests on a busy machine | Bug #47 (PR #59): the CV guard's cost limit measures CPU time, best of five, instead of one wall-clock sample; the SIGTERM test is split, because `tsx` kills a child that doesn't acknowledge the signal in time, so the log line was never guaranteed through the wrapper. Test-only. Merged; follow-ups #60, #61 | 🟢 | 0.25 | — | 05v (section) |
| 5ab | No false red suite | Bug #61 (PR #64): the event loop turns after every test (41 synchronous tests in one file had kept a worker from reading vitest's replies for 63 s, past its 60 s limit), idle test connections close after 1 s, at most six workers, hang limits at 60 s, and the embed deadline is checked by order. Beside another suite: 0 of 10 runs green before, 10 of 10 after. Test-only. Merged; follow-up #65 (PR 5ac) | 🟢 | 0.5 | — | 5ab |
| 5ac | Row-order test without dead rows | Bug #65 (PR #67): the test's own vacuum left dead rows when another session held an old snapshot, so it compared a clean table with a dirty one. It rewrites with `TRUNCATE` now and holds such a snapshot on purpose: old fails 10 of 10, new 0 of 20. Test-only. Merged; follow-ups #68 (5ae), #69 (5ad) | 🟢 | 0.5 | — | 5ac |
| 5ad | Capped read on a settled index | Bug #69 (PR #72): a vacuum moving the crawl's rows into the word index counts them twice, so the search sliced the wrong tier and read 911 chunks (likely, not proven, for the one failure seen). The test vacuums after loading and prints its plan; a new test covers the candidate limit, which nothing in the file protected. `scripts/half-moved-index.ts` forces the state. Not reached on a production-sized copy. Merged | 🟢 | 0.5 | — | 5ad |
| 5ae | Reversed ids change only the ids | Bug #68 (PR #71): the test reversed ids with an `UPDATE`, and an autovacuum could then push "engineer" past the candidate cap (#32). Both sides are now written the same way, and the test checks that the ids really reversed. Forced: old fails 9 of 10, new 0 of 10. Test-only. Merged | 🟢 | 0.5 | — | 5ae |
| 1h | Keep the search warm | Bug #55: the first searches after a quiet hour hit the 4 s deadline on cold reads. The warm-up repeats every 10 min (`SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS`, 0 = boot only) on its own connection; its log line gives each relation's ms and the pages that had left `shared_buffers`; successful health checks are no longer logged. PR #29. Effect on the live server not measured yet; the next deploy's log decides the hypothesis | 🟡 | 0.5 | — | 1h |
| 1i | Stop without cutting a search | Bug #60 (PR #63): the containers start node itself with `--import tsx`; the `tsx` command killed a busy service about 60 ms after SIGTERM, with its requests in flight. `tsx` is a production dependency now, and a test guards that. Merged; not deployed (#57) | 🟡 | 0.5 | — | 1i |
| 1j | The image is built on GitHub | Feature #94 (PR #95): a workflow builds the service's image, checks what is inside, smoke-tests it through `compose.yaml` and publishes that same image by commit SHA; `main` only moves forward. `SEARCH_SERVICE_IMAGE` in `.env` names the one to run. First image published 2026-12-24 (fccbb1d, 135 MB, public). Merged; the server hasn't pulled it yet (#57) | 🔴 | 0.5 | Deploys without a build on the server | 1j |
| 6 | Eval | Frozen snapshot in schema `eval` + its manifest; ~30 gold queries; `pnpm eval --save`; first rows; **fixture gold set (~15 queries) running in CI with no keys** | 🟡 | 1.75 | A2 | 07 |
| 7 | Search UI, no LLM | Home, results, manual chips, job cards with excerpts and Ashby links, collapse of multi-location copies, degraded states; **"under the hood" panel for search** | 🟡 | 1.5 | — | 08 |
| 7e | Dark cited mark | Bug #141: the cited part of a passage gets its own `--c-mark` token, unchanged in light and visible in dark (2.40:1 on the page, ink 6.61:1 on it); a test parses `tokens.css` and holds the ratios | 🟢 | 0.1 | — | 7e |
| 7f | Newest sort and posted labels | #166 / PRD 008: Most relevant \| Newest (`sort=newest`, the same cards reordered by date, undated last), 'Posted 12 Dec' up to 90 days and muted 'Posted 8 months ago' after, 'Open jobs, checked <date>' on results. Merged (#170) | 🟡 | 0.5 | — | 7f |
| 7g | Match button needs a CV | Bug #180: 'Match my CV' truly disabled on an empty or whitespace box, muted reason beside it; a refusal wins. Merged (#182) | 🟢 | 0.25 | — | 7g |
| 7h | Installable app | Feature #75 (PR #78): manifest, icons and theme colour, no service worker and no offline mode; the home page's ad link opens a new tab. Merged 2026-12-24 (#78) | 🟡 | 0.25 | — | 7h |
| 7i | Repository link and takedown route | Feature #76 (PR #80): `/about` links the repository and sends takedown requests to a public GitHub issue; saved commits on `/eval` are plain text, because none of the 9 is on `main`; links that leave the site open a new tab. Merged 2026-12-24 | 🟡 | 0.25 | — | 7i |
| 7j | The search page tries again by itself | Feature #104, mitigates #55: when the search service doesn't answer (its 503 at 4 s included), the page asks once more, says so, and logs the outcome. The retry is free because of a row the server wrote for a search that paid, not because of anything the browser sends. Merged (#107), two review rounds | 🔴 | 0.5 | — | 7j |
| 8 | Limits and budget | `rate_limits`, `llm_usage`, per-IP and global windows, daily and monthly budget stop, one wrapper every LLM call must go through | 🔴 | 0.5 | — | 09 |
| 9 | Query → filters | Haiku 5.5 structured output, cache, fallback to unfiltered, chips prefilled from the model, filter eval; **replay fixtures** | 🟡 | 1.25 | A5 | 10 |
| 10 | CV match | `/match`: redaction, profile, multi-query retrieval, Opus 5.5 answer with `search_result` citations and server-side fallbacks, per-job sections, failure path; nothing stored; **one recorded match for replay** | 🔴 | 1.75 | A6 | 11 |
| 10o | A place is not a gap | Bug #8 (PR #87): a job's location is never listed as a gap; an ad that excludes the person gives "no fit", and a job elsewhere or an unmentioned work permit gets a "Location:" line. The reported line never reproduced (0 of 26), so the CPO's re-walk decides. New replay recording for the tests only; the public example is unchanged. Merged; live with the app | 🟡 | 0.5 | — | 10o |
| 10p | Match timeout test waits for the call | Bug #88 (PR #92): the wait counted 10,000 event-loop turns, which a slow database outlasts. It now waits in real time for the call, up to 30 s, beside the faked timers. The profile deadline's test also fails now when the deadline is 1 ms early. Test-only | 🟢 | 0.1 | — | 05v (section) |
| 10q | A match looks only for jobs open to where you live | #102 (PRD 009, #100; PR #115): one decision (hand filters > picked country > the CV's country > none) drives the search filter, the model's place rule and the outcome; `place` on `/api/match`; the ad's residence passage goes to the model; an empty result caused by the place gives the match back, at most 3 a day per address. Merged, two review rounds. Full effect only after #110 | 🔴 | 0.75 | 5ag | 10q |
| 10r | "Where you can work from" | #103 (PRD 009, #100; PR #120): the control (from my CV, a country, anywhere), the line that says which place was used, the states, and every place an ad lists with the visitor's country first. The page says what ads list, never who they are open to. Merged, two review rounds | 🟡 | 0.5 | 10q | 10r |
| 11 | Full crawl and daily schedule | First full crawl and the ~7-day embedding run on the self-hosted database (starts by 01-04); the daily schedule next to it with a token cap; a health check that alarms through GitHub; storage, crawl time and query latency measured at full size | 🔴 | 0.5 | A1, A3, A4, A7 | 12 |
| 11f | Boards without a hosted page | Bug #77 (PR #85): one `HEAD` per board before the crawl; a second 404 with no 200 in between removes the board's jobs, any other answer never does; over 5% of the boards that answered, or of their jobs, no 404 is believed. Measured 2026-12-24: 56 of 3,651 boards, 755 jobs (1.33%). Migration 0008, ~15 min more per crawl. Merged; not deployed (#57) | 🔴 | 0.5 | Links on our cards open | 11f |
| 11g | Lesson 12 finished | #41 (PR #114, docs): the real daily runs, the four bad days, and 4,190 to 57,536 jobs. Merged, two review rounds; tagged through `tags.json` (#119), because 11b started the lesson | 🟢 | 0.2 | — | 12 |
| 11h | A crawl cut short is run again | #118: a `running` crawl whose process is gone (the crawl lock is free) is run again when the crawler starts. Any start but the day's own needs fewer than 3 crawls in the last 24 h: at most 4 in any 24 h, runs by hand aside. Health reports it as `failed` and says how long since a crawl ended `ok`; the alarm checks that against the same 36 h. No migration. Works once the server is deployed | 🔴 | 0.5 | — | 11h |
| 12 | Eval and about pages | `/eval` from `eval/results.json`, both series, each metric explained with a worked example; `/about` with data source, non-affiliation, privacy, takedown contact | 🟢 | 0.5 | — | — |
| 13 | Launch | Domain, protection off, `noindex` on results, footer disclaimer, **repository made public, README final**, launch checklist run | 🟡 | 0.75 | — | — |
| 13b | Public hygiene | Directive #199: server specifics out of HEAD, CI guard `check-public-hygiene.sh`, SECURITY.md, alarms scoped to our repo (forks skip). **Merged** 2026-12-21 (GitHub #206), two rounds | 🟡 | 0.5 | HEAD is safe to publish through the filtered copy (#201) | none |
| 13c | Fork-ready | Directive #199: README "Run your own" verified on a fresh clone with empty DBs, `crawl --boards`, scripts read `.env.local`, `VOYAGE_TOKEN_CEILING` in .env.example. **Merged** 2026-12-21 (GitHub #207), one round | 🟡 | 0.5 | A fork gets search answering from the README alone | none |
| 13d | Lesson tags | Bug #37 (PR #40): `docs/lessons/tags.json` and `pnpm lessons:tags --push` put each `lesson-NN` tag on its merge commit; `pnpm lessons:check` fails CI on a missing tag or path. 41 tags pushed 2026-12-22, 199 links, none broken. 03, 07 and 12 aren't finished: #41 | 🟡 | 0.5 | — | 13d |
| 13e | Visit counter | Feature #10 (PR #81): `src/proxy.ts` counts page loads per UTC day, page and referring site or app in the app database (migration 0007), read with `pnpm visits`; the page never waits for it. Merged 2026-12-24, **off** until the migration is applied and `PAGE_LOADS=on` is set (#82) | 🔴 | 0.5 | — | 13e |
| 13f | Lessons 03 and 07 | #41 (PR #79): lesson 03 written, 07 finished with the real snapshot (49.3% as a floor, 22 of 71 cards ungraded). Lesson 12 waits for #28; 13 is not part of the launch. Merged 2026-12-24 | 🟢 | 0.5 | — | 03, 07 |
| 14 | Citation-support eval ✂ | 20 synthetic CVs, deterministic checks, Haiku judge, 30 hand labels, Opus vs Sonnet row on `/eval` | 🟡 | 1 | — | 13 |
| 15 | Streaming CV answer ✂ | Stream the answer so the first job shows in ~3 s | 🟡 | 0.5 | — | — |
| 15b | CV match panel ✂ | "Under the hood" for the match: jobs and chunks sent, extracted profile, prompt outline, model, tokens, cost | 🟡 | 0.25 | — | 11 (adds to) |
| 16 | `function` by Haiku ✂ | Batch-classify jobs the rules file under `other` (~$2 one-off, estimated) | 🟡 | 0.5 | — | — |
| 17 | Turnstile on `/match` ✂ | Bot check before the CV match | 🟡 | 0.5 | — | — |
| 18 | Compare modes ✂ | Vector, text and hybrid side by side for one query, loaded on demand | 🟡 | 0.5 | — | 08 (adds to) |

Days include each PR's lesson draft, which starts as the PR description's Lesson section. Rúben's edit pass (~0.2 per lesson) is counted separately in the cost table above. After merging
a PR that completes a lesson, the CTO tags it (`pnpm lessons:tags --push`, spec §20.1).

✂ = cuttable. None of 14–18 is needed for launch.

### If time runs short, cut in this order

1. PRs 15, 16, 17, 18 and appendix A: never started.
2. PR 14 and lesson 13: after 01-26. The spec keeps the plan for it (§10), which meets the "at
   least a plan" bar.
3. PR 15b (CV match panel).
4. The edit pass on lessons 08–12: they stay in the repo as drafts, marked as such.
5. Replay mode for lessons 10–11: those lessons then need an Anthropic key (~$0.01 with Haiku).
6. PR 11's scale: launch on the boards embedded by then (the run resumes where it stopped) and
   grow after launch.
7. The edit pass on lessons 02–07 (drafts ship).
8. PR 9: launch with manual chips only. This drops "plain words", so it is the last resort.

**Never cut:** PR 8 (budget) before any LLM endpoint is public; PR 6 (the eval is goals 1 and 3);
the delete guard in PR 3; the synthetic fixture corpus and the no-keys setup (it is also the CI
regression test); the rule that no real ad text enters git.

### Rules that hold for every PR (goal 3)

- The PR description's **Lesson** section is committed as `docs/lessons/NN-topic.md` in the same
  PR, in the template of spec §20.1. Until Rúben has edited it, its first line says "Draft".
- Fixtures in git are synthetic. Real responses used while developing go in `fixtures/real/`
  (git-ignored; CI fails if a file under it is committed).
- Code follows spec §20.8: comments say why and cite the measurement, pure functions with
  table-driven tests, a header on each module naming its lesson.
- Numbers in lessons are copied from command output and marked measured or estimated.

## Per-PR detail

### PR 1 — Scaffold and schema 🟡

- **Acceptance**
  - `pnpm test`, `pnpm typecheck`, `pnpm lint` pass locally and in CI.
  - `pnpm db:migrate` creates every table and index of §4 on an empty Postgres 17 with pgvector ≥ 0.8.
  - No secret in the repo; `.env.example` lists `DATABASE_URL`, `VOYAGE_API_KEY`, `ANTHROPIC_API_KEY`, `LLM_MODE`.
  - `LICENSE` (MIT), `LICENSE-docs` (CC BY 4.0) and `NOTICE` (openroles credit) exist; the README
    has the seven sections of spec §20.2, with placeholders where the content comes later.
  - `docker compose up -d db && pnpm db:migrate` works on a fresh clone with no `.env` secrets.
  - CI fails if any file under `fixtures/real/` is tracked.
- **Verify:** the three commands' output; `\d+ chunks` showing `halfvec(512)` and the HNSW index;
  `select extversion from pg_extension where extname = 'vector'`.
- **Decision to record:** drizzle + postgres.js as in vagas. On Vercel, postgres.js goes through
  Neon's pooled connection string; Neon's HTTP driver was not chosen, to keep one driver in the
  app, the scripts and the tests.
- **Risk note:** migrations are 🔴 in the risk map when they rewrite data. This one creates tables
  in an empty database, so the PR is 🟡. Every later migration that alters `chunks` is 🔴.

### PR 1b — Hosting 🔴

🔴 because it sets secrets, opens the only path from the internet to the self-hosted machine and
decides which header the rate limits trust. Design: spec §14.

- **Acceptance**
  - The app is on Vercel behind Vercel Authentication. To check first: on Hobby, which URLs the
    protection covers (the production `*.vercel.app` alias may stay public; if so, nothing is
    promoted to production before launch).
  - The app database is a Neon Free project; `pnpm db:migrate` ran on it. `APP_DATABASE_URL` is
    read for `rate_limits` and `llm_usage` and falls back to `DATABASE_URL` (tested). The limiter's
    and the budget's concurrency tests pass against Neon's pooled connection, or the PR says which
    connection string they need.
  - On the self-hosted machine: Postgres 17 with pgvector, migrated; the search service of PR 5b
    running; reachable only through the tunnel. Without the bearer secret the public hostname
    answers 401; the database port is not reachable from outside.
  - One search typed into the deployed app returns jobs from the self-hosted database (the pilot,
    restored from a dump, is enough).
  - The client IP: a request sent with a forged forwarding header is counted against the real
    address (shown with two requests).
  - Measured: the hop's added latency (20 searches), the first limit check after 10 idle minutes
    (5 samples), the service's idle memory.
  - A8 checked: Vercel's Hobby terms read against this project (no ads, no payments).
  - `git grep` for the machine's host name, address and tunnel name finds nothing. Secrets exist
    only in Vercel's environment settings and in an untracked `.env` on the machine.
- **Verify:** an anonymous `curl` of the app URL returns 401; `curl` of the service hostname with
  and without the secret; the migration output; the measurements table.
- **Needs Rúben:** linking the Vercel project and creating the Neon project (accounts); on his
  machine, starting the compose file, adding the tunnel route and setting the secrets. Agents have
  no access to that machine: every step there is a command he runs, written out for him. Its
  capacity was read on 2026-12-13 (see "Carried from PR 1b" above): disk is ample, memory is tight.
- **Stop and say so if:** the machine can't spare that (fallback: a third of the boards, `docs/company/decisions.md`);
  Hobby can't protect the URL; the hop adds more than 300 ms.

### PR 2 — Ashby client and normalisation 🟡

- **Acceptance**
  - Fixtures: the synthetic corpus in `fixtures/corpus/`: ~200 ads across ~20 invented companies in
    the exact API shape, covering the awkward cases listed in spec §20.3. Written in-session, no
    API spend. Real responses used to check the shape stay in the git-ignored `fixtures/real/`.
  - `fetchBoard(slug, etag)` returns `{ status: 'ok' | 'not_modified' | 'not_found' | 'error', jobs, etag }`,
    sends `If-None-Match` and `Accept-Encoding: gzip`, honours `Retry-After`.
  - Normalisers are pure, with table-driven tests: hourly/weekly/monthly salary → EUR/year; "Remote -
    European Union" → `regions: ['EU']`; `workplaceType` null + `isRemote` true → `remote`; ≥ 30
    title → seniority cases; ≥ 40 title/department → function cases taken from the sample.
  - A schema-invalid job is dropped and counted, never thrown.
- **Verify:** `pnpm test`; `pnpm tsx scripts/probe.ts ashby` prints the normalised rows for one live board.
- **Not verified:** rule coverage beyond the sample's 940 jobs; how far the synthetic ads differ
  from real ones (the two eval series will show it).

### PR 3 — Crawl, diff, delete 🔴

- **Acceptance**
  - `pnpm tenants:sync` upserts the openroles list plus `seeds/ashby-extra.txt`; running it twice changes nothing.
  - `pnpm crawl --limit 200` fills `jobs` for 200 boards; an immediate second run reports ~all `not_modified` and writes 0 rows.
  - Tests against a real Postgres: a job missing from a `200` response is deleted; one 404 deletes
    nothing, three do; a run that would delete > 20% aborts with nothing deleted; a job changing
    only a field outside the facts chunk (department) updates the row and plans 0 embeddings; a
    location change plans exactly 1 (the facts chunk, PR 4a).
  - At most 2 requests in flight, ≥ 250 ms apart (asserted with a fake clock).
  - `--dry-run` prints the plan and writes nothing.
- **Verify:** tests; two real runs with the `crawl_runs` rows pasted into the PR; `--dry-run` output.
- **Not verified:** behaviour at 3,600 boards (PR 11).
- **Lesson 01** (getting the data), tag `lesson-01`. Exercise: change one fixture ad's salary and
  one's description, run the crawl against the fixtures, predict then check how many chunks get re-embedded.

### PR 4 — Chunk and embed 🟡 (built as 4a, then 4b)

- **4a (after PR 1):** HTML → markdown, the ported chunker and planner, the Voyage client with
  `output_dimension` tested against a fake, the facts chunk and the heading prefix. Lesson 02.
- **4b (after PR 3 and the fixture corpus of PR 2):** everything below that writes rows or calls
  Voyage, plus `pg_total_relation_size` per table and index, per 1,000 jobs, for the storage
  decision of `docs/company/decisions.md`. Lesson 03.

- **Ported from vagas:** `chunk.ts` and its tests (unchanged); `plan.ts` (the hash and diff logic,
  with `Source` becoming a job); `voyage.ts` (plus `output_dimension`). **Not ported:** `context.ts`
  (contextual retrieval tied).
- **Acceptance**
  - HTML → markdown keeps headings and lists; bold-only lines become headings; tests on 5 fixture ads.
  - `fixtures/embeddings/` holds the fixture chunks' vectors and ~40 query vectors; `pnpm dev:setup`
    loads them; with no `VOYAGE_API_KEY`, vector search on a cached query works and any other query
    falls back to text with a message.
  - Every chunk's heading starts with `Company — Title`; every job has one facts chunk.
  - Re-running the embed step on unchanged jobs calls Voyage 0 times; editing one paragraph embeds 1–2 chunks.
  - Identical text in two jobs is embedded once.
  - `term_stats` is rebuilt at the end of the run.
- **Verify:** tests with a fake Voyage; one real run over the pilot with tokens used and chunk
  count pasted (the first Voyage spend: free tier).
- **Stop and say so if:** `voyage-4` rejects `output_dimension: 512` (A2). Then 1,024-dim `halfvec`.
  Also if Voyage's terms forbid committing embeddings (spec Q8): then `pnpm dev:setup` embeds the
  fixtures with the learner's free key.
- **Lessons 02** (chunking) and **03** (embeddings in Postgres), tags `lesson-02`, `lesson-03`.

### PR 5 — Retrieval 🟡

- **Ported from vagas:** `search.ts` (vector, text, hybrid), `fuse.ts`, `query-cache.ts`.
  **Changed:** `ts_stat` per query → `term_stats`; `kind` filter → the filter set of §7; group by job
  after fusion. **Not ported:** `rerankSearch`.
- **Acceptance**
  - `pnpm search "staff backend engineer payments" --remote --region EU --salary 120000` prints 20
    jobs, one line each, with the best chunk and both ranks.
  - Test: with the HNSW index forced and a filter matching < 1% of chunks, the search returns k rows (the vagas PR 4 case).
  - Test: a board with 50 near-identical jobs occupies at most 1 card after the `dedupe_key` collapse.
  - `--mode vector|text|hybrid` all work; `text` works with no Voyage key.
- **Verify:** tests; `EXPLAIN ANALYZE` of the filtered vector query on the pilot; p50 and p95 over 50 queries.
- **Lessons 04** (filtered vector search), **05** (keyword and hybrid), **06** (grouping by job),
  tags `lesson-04` to `lesson-06`. Each exercise runs on the fixtures with no keys, e.g. for 05:
  set `MAX_DF` to 1 and watch which gold query drops.

### PR 5b — Search service 🔴

🔴 because it is an authenticated endpoint on the public internet in front of hardware Rúben owns,
and a contract between two deploys. Design: spec §14.

- **Acceptance**
  - `pnpm service` starts a Node HTTP server with `POST /v1/search` (PR 5's request and result,
    validated with its zod schemas) and `GET /v1/health` (database reachable, last crawl run's
    status and age; no secret needed, no detail beyond that). Everything else is 404.
  - Auth: `Authorization: Bearer <SEARCH_SERVICE_SECRET>`, compared in constant time. A secret
    shorter than 32 characters, or none, and the process refuses to start. Tests: no header, wrong
    scheme, wrong secret, right secret.
  - Bounds: request body ≤ 16 KB, a per-request time limit that also cancels the SQL, a cap on
    requests in flight. Each has a test.
  - Logs hold no query text and no body: a test searches the log output for a marker string.
  - App side: `searchRemote()` has `search()`'s signature. `SEARCH_SERVICE_URL` unset → in-process
    `search()`; set → HTTPS with a 5 s timeout. A timeout, a 5xx, a 401 and a body that fails the
    result schema each become the typed `unavailable` result (four tests). No retry.
  - A Dockerfile for the service (which also runs `pnpm crawl` and `pnpm embed`), and a compose
    file with Postgres + pgvector (a `shm_size` large enough for a parallel index build) and the
    service, holding variable names only.
- **Verify:** tests against a real server on a random port and the test database; `curl` for 401
  and 200; the image builds; image size and idle memory reported.
- **Not in this PR:** the deploy (1b), the daily schedule (11), endpoints for the CV match (10)
  and `/about` (12).
- **Decision to record:** no web framework unless the engineer shows what `node:http` costs here.

### PR 6 — Eval 🟡

- **Ported from vagas:** `eval.ts` scoring (`matches` becomes a job-id match), the `scripts/eval.ts`
  shape, the results-file convention.
- **Acceptance**
  - `pnpm eval:snapshot` freezes ~300 boards into schema `eval` (run once; the command refuses to overwrite).
  - `eval/gold.ts`: ~30 queries in the four groups of §10, labelled by pooling **before** any tuning.
  - `pnpm eval --save` appends a row to `eval/results.json` and `docs/eval-results.md`.
  - Rows committed: vector, text, hybrid, best-chunk vs top-3-sum grouping, 512 vs 1,024.
  - `eval/snapshot-manifest.json` (slug, job id, URL, content hash, capture date) is committed; the
    ads' text is not. `pnpm eval:snapshot --from-manifest` rebuilds what is still open.
  - `pnpm eval --corpus fixture` runs with no keys and in CI; a drop in fixture recall fails the build.
- **Verify:** the results table in the PR; scoring unit tests.
- **Not verified:** answer quality (PR 14).
- **Needs Rúben:** ~2 hours of labelling the snapshot gold set. No one else can do it.
- **Lesson 07** (measuring retrieval), tag `lesson-07` once it covers the real snapshot.

### PR 7 — Search UI, no LLM 🟡

- **Before it starts:** PR 5e (the fields the screens show and the search did not send). The
  handoff is merged: `design/07-search/handoff.md`, with the CTO's decisions in its section 0.
- **Acceptance:** the screens of §3.1 with manual chips; shareable URLs; each degraded state
  reachable by a flag; cards link to `jobUrl` and `applyUrl`; keyboard-usable; works at 375 px wide.
  The "under the hood" panel shows the launch list of spec §20.5 from data the request already
  has (no extra query); model output in it is rendered as escaped text.
- **Verify:** Playwright screenshots (desktop, mobile, one degraded state, the panel open) in the
  PR; one component test for chip → URL → query; one test that a `<script>` in a parsed filter value
  renders as text.
- **Lesson 08** draft, tag `lesson-08`.

### PR 8 — Limits and budget 🔴

- **Acceptance**
  - `withBudget(kind, fn)` is the only path to the Anthropic client (an eslint rule forbids importing the SDK elsewhere).
  - Tests: the 31st parse in an hour from one IP hash is refused; the call that would pass $2/day is
    refused **before** it is sent; windows roll over; two concurrent requests can't both take the last slot.
  - IPs are stored only as an HMAC with a salt that rotates daily.
  - A refused call returns a typed result the UI turns into the messages of §11.
- **Verify:** tests against a real Postgres, including the concurrency one; the console spend limit
  on the dedicated workspace shown in a screenshot.
- **Lesson 09** draft, tag `lesson-09`.

### PR 9 — Query → filters 🟡

- **Acceptance**
  - `parseQuery` returns the §8 schema, validated by zod; unknown enum values are dropped, not passed to SQL.
  - Cached by normalised query: the second identical search makes 0 Anthropic calls.
  - Refusal, timeout (2.5 s) and invalid output each fall back to unfiltered search with the page saying so (three tests with a fake client).
  - Filter eval on the gold queries: exact match per field reported. Target ≥ 90% of fields, not a gate.
  - Chips are prefilled from the parse; editing them makes no LLM call.
- **Verify:** tests; the filter-eval table; 10 real queries with latency and cost from `llm_usage`.
- **Stop and say so if:** Haiku 5.5 rejects structured output (A5).
- **Replay:** `LLM_MODE=replay` serves recorded responses for the README's example queries through
  the same client interface. **Lesson 10** draft, tag `lesson-10`.

### PR 10 — CV match 🔴

- **Ported from vagas:** `answer.ts` (`answerRequest`, `parseAnswer`, `costOf`, the fallback beta
  and `fallbacks: "default"`), with one `search_result` per **job** instead of per chunk.
- **Acceptance**
  - Tests with a fake client: citations map to the right job and chunk; a section for a job id that
    wasn't sent is dropped; a `fallback` block is surfaced as "answered by …"; a final refusal shows
    the retrieved jobs without reasons.
  - E-mail addresses, phone numbers and URLs are removed before any external call (tested on synthetic CVs).
  - A test greps the database and the logs after a match for a marker string placed in the CV: 0 hits.
  - Input over 15,000 characters is refused before any call.
  - 3 per IP per day and 30 per day globally, through PR 8's wrapper.
  - Five real runs on synthetic CVs: cost, latency and token counts pasted.
- **Verify:** tests; the five runs; screenshots of a result with citations expanded.
- **Not verified:** answer quality beyond reading those five (PR 14).
- **Replay:** one recorded match on a synthetic CV over the fixture corpus. **Lesson 11** draft,
  tag `lesson-11`.

### PR 11 — Full crawl and daily schedule 🔴

Runs on the self-hosted machine, next to the corpus database (spec §5.3, §14). Every command there
is run by Rúben from written steps. **Starts by Mon 2027-01-04**: the embedding run takes ~7 days
at the free tier's rate limit.

- **Before it starts:** PR 1b done; chunk rules frozen by PR 6; `--max-tokens` for the run approved
  by the CTO with the estimate (~100 M of the 200 M free tokens).
- **To measure at full size (from PR 5e):** the count stage is one scan of `jobs` per search
  (1.0 ms on the pilot's 4,191 jobs **(M)**); a company filter no longer counts through its index.
  If it shows at ~70× the rows, cache the corpus total in the service or count through an index.
- **Acceptance**
  - First full crawl, then `pnpm embed` to the end. The run survives a restart of the machine: it
    resumes from the stored vectors, and the tokens of every part are in `crawl_runs`.
  - The pilot's vectors are carried over by chunk hash, not embedded twice.
  - A daily schedule next to the database runs `pnpm crawl` with a daily token cap set from the
    measured churn (A7), so the crawl can't drain what is left of the allowance.
  - The alarm: a GitHub Actions schedule calls the service's health endpoint (its URL is a CI
    secret, never printed) and fails when the last crawl is older than 36 hours or `aborted`, or
    nothing answers. GitHub e-mails the owner.
  - Measured and written into spec §13–14 replacing the estimates: boards, jobs, chunks, embed
    tokens, database size, crawl minutes, 304 share on day 2.
  - Search p95 on the full corpus for the 30 gold queries, filtered and unfiltered, at the
    service and from Vercel.
  - A sample of location strings with their country tags from the full corpus, read by a person:
    PR 2c's rule was measured on 571 pilot strings and 504 sample jobs only, and review found two
    ways it hid jobs that neither data set showed. Wrong tags are fixed in the rule and applied
    with `pnpm crawl --refetch`, which embeds nothing for a tags-only change.
- **Verify:** the `crawl_runs` rows for three consecutive days; the measurements table; one forced
  failure of the health check.
- **Lesson 12** draft (what changed at full size: the estimates of spec §13–14 beside the measured values), tag `lesson-12` once it is complete.
- **Stop and say so if:** Ashby returns 429s (A1); the database passes 4 GB (A3, raised from 3 GB
  by the pilot's sizes); p95 > 1 s (A4); the run won't finish by 01-13 (then launch on the boards
  embedded so far); the running Voyage total nears 150 M tokens.

### PR 12 — Eval and about pages 🟢

- **Acceptance:** `/eval` renders `eval/results.json` with the latest per-query ranks and the "what
  didn't work" section; `/about` carries the data source, non-affiliation, the privacy table of §11
  and the takedown contact.
- **Verify:** screenshots; the two pages build with no database connection.
- **Built as 12a, 12b and 12c** (2026-12-13), from `design/12-eval-about/handoff.md`. 12a: the
  saved row gains per-query ranks, a worked example and corpus counts, all optional so old rows
  read; one new run saved; the reader the page imports. 12b: `/about` and the footer link. 12c:
  `/eval`, the header link and the footer's second link.

### PR 13 — Launch 🟡

- **Checklist**
  - [ ] Blocking question 1 resolved; if "tell first", the note was sent ≥ 5 days ago with no objection.
  - [ ] Budget and rate limits verified in production with a throwaway key at a $0.10 daily limit.
  - [ ] Three consecutive green crawls.
  - [ ] Results pages `noindex`; footer disclaimer on every page.
  - [ ] Domain live; protection off; the 4 example queries and one CV match checked by hand on a phone.
  - [ ] No real ad text in any commit: `git log -p` searched for three marker phrases taken from real ads in `fixtures/real/`.
  - [ ] No secret in history (a secret scanner run over the whole history).
  - [ ] Fresh clone on a clean machine: the README's no-keys commands run; `pnpm eval --corpus fixture` reproduces the committed row.
  - [ ] Lessons 01–07 edited; 08–12 present and marked "Draft"; `pnpm lessons:check --strict` passes (spec §20.1).
  - [ ] Repository switched to public (Rúben does this himself).
- **Verify:** the checklist with a link or screenshot per line.

### PR 14 — Citation-support eval ✂ 🟡

- **Acceptance:** §10's five steps; a row on `/eval` per model (Opus 5.5, Sonnet 5.5): % supported,
  % uncited, judge-vs-human agreement on 30 pairs; total cost reported.
- **Verify:** the table; the 30 hand labels committed.
- **Outcome it decides:** whether the CV answer stays on Opus 5.5 or moves to Sonnet 5.5.

### PRs 15–18 ✂

- **15 Streaming:** first job section visible in ≤ 4 s on 5 runs; citations still map correctly when parsed from a stream.
- **16 Function by Haiku:** share of jobs under `other` before and after; 50 hand-checked.
- **17 Turnstile:** a match without a valid token is refused server-side.
- **15b CV match panel:** shows what spec §20.5 lists; the CV-derived profile appears only in the
  response to the visitor who sent the CV (test: nothing of it in the database or logs).
- **18 Compare modes:** loads only on click; counts against the search rate limit.

## What gets reused from vagas

| vagas file | Fate here |
|---|---|
| `src/lib/rag/chunk.ts` (+ tests) | Ported unchanged |
| `src/lib/rag/plan.ts` | Ported: hash, diff, `embeddingInput`; the source is a job, not a file |
| `src/lib/rag/voyage.ts` | Ported; adds `output_dimension`; rerank call left out |
| `src/lib/rag/search.ts`, `fuse.ts` | Ported; filters, `term_stats`, grouping by job added; rerank dropped |
| `src/lib/rag/query-cache.ts` | Ported; also caches the parsed filters |
| `src/lib/rag/answer.ts` | Ported; one `search_result` per job; new system prompt |
| `src/lib/rag/eval.ts`, `scripts/eval.ts` | Ported; targets are job ids |
| `src/lib/rag/context.ts` | Not ported (tied in vagas PR 9) |
| `scripts/index-rag.ts` | Idea only: the indexer becomes the crawl's embed step |
| vagas' deploy script, compose file and `Dockerfile` | Dockerfile kept working as the exit path from Vercel; the rest unused unless the §14 switch trigger fires |

## Verification left open at launch

- Answer quality, unless PR 14 ships.
- Location correctness beyond the gold set's filter-heavy queries.
- Behaviour under real abuse: limits are tested, not attacked.
- Ashby's view of the product, until they answer.
- Whether a stranger can follow the lessons: nobody outside has tried them at launch.
- The snapshot eval numbers can't be reproduced by a reader; only the fixture series can.
- **Carried from Design 10 and PR 10c (2026-12-13):**
  - *PR 10d's brief.* The route already sends what the handoff lists as missing: `counted`, `limit`
    and `timings` are on every outcome line, and the steps are streamed. So "n left today", the
    answer's time, the step states of the wait, whether a fault of ours counted, and "this did not
    use one of your matches" on a budget refusal are all in the first build. Only the CV / Job pair
    and the marked part of a passage wait for PR 10b. The handoff's section 6.1 words replace
    `MESSAGES` and `cvMatchMessage`, so each string has one source. `call_exceeds_budget` is worded
    as a fault of this site, with no advice to shorten the CV. The spend line is shown.
  - *PR 10b's list, added:* if a `search_result` block becomes one sentence, a cited block carries
    its start and end inside its passage; whether a `no_fit` section's one line lands in `notes`;
    how often the model writes a sentence before "Reasons:".
  - *PR 1b:* a 413 closes its connection with a `connection: close` header, measured against
    `next start` **(M)**. Behind Vercel the platform owns the socket: check there that an oversized
    post without a length leaves nothing open. Also from 10c: the 85 s function limit, and that a
    match runs to its end (and settles its budget reservation) after the visitor leaves.
  - *Before launch (PR 13's checklist):* the match screens in Firefox and Safari, with a screen
    reader (is the marked part of a passage announced, how do the list rows read), at a larger
    default font size, and the leave-the-page question on iOS Safari.
- **Carried from PR 9c (2026-12-13):**
  - *PR 9b's list, added:* `parseClientFromEnv` returns the real client (one place); the home page's
    loading words become "Reading your sentence" once sentences are read; `searchQueryFor` is the
    one function to change if the search should run on the model's `semanticQuery`.
  - *A test to watch:* `match.test.ts › room for the profile but not the answer's worst case` failed
    once for the engineer during a full-suite run under load and passed 5 of 5 alone; the CTO did
    not see it fail in three full runs. If it fails again, find out why before re-running.
    **It failed again (2026-12-14), in CI on PR 9b's branch**, which changes nothing it runs: line
    418, a returned job with no excerpts, after 33 ms, so neither load nor time. Not re-run. It is
    its own PR (`10f`, AI engineer): show the cause, then fix the test or the code.
  - *The next UI PR that touches the parsed-search views* runs `design/10-match/built/screenshot.cjs`:
    its clipping of the failure views was written in review and has not been run.
  - *Rule for briefs:* a fact about the code in a brief is checked against the code first. This
    brief said the sentence reader had its own rate limit; it had none.
  - *Rule for reviews:* when every test hands in its own fake for a dependency, mutate the line that
    supplies the real one. That line is the wiring, and nothing else covers it.
- **Carried from PRs 12c and 9b (2026-12-14):**
  - *PR 13's list, added:* the sentence step adds about 1.3 to 1.9 s to a first-time search (A5's
    latency target is not met). Decide there whether the page shows the word results while the
    sentence is read. Also: `/eval` shows one saved run per series today; look at it again once
    PR 4c adds the vector and hybrid rows.
  - *PR 10b's list, added:* the SDK's client-wide `timeout` fires regardless of the caller's abort
    signal, the SDK retries twice unless told not to, and `ANTHROPIC_LOG=debug` prints request
    bodies: the match client must set all three as `src/lib/llm/anthropic.ts` does (it goes through
    the same file). A timed-out call is recorded at its reservation, which is a ceiling.
  - *Tests to watch:* two failures in `rate-limit.test.ts` and a 503 in `server.test.ts` in a
    full run that crossed midnight UTC with the database going down under it. Probably the
    database; if either fails again with the database up, look at the day boundary first.
  - *Rule for the machine:* one full suite at a time across the whole team while an embedding run
    is going. Two suites, a build and the run together took the load average past 40, and Docker
    stopped.
  - *Rule for briefs:* a brief does not forbid a directory; it says what must not change in it.
    PR 12c's brief said "do not edit `eval/`", and the right fix for a build warning was there.
- **PR 11 split into 11a, 11b and 11c (2026-12-14)**, as PR 1b was: what can be built and proven in
  the repository (11a, 11b) starts now; the run on the machine (11c) waits for the deployment.
- **Carried from the night of 2026-12-14:**
  - *Needs Rúben (privacy):* Voyage's terms let an account opt out of storage and training only
    with a payment method on file (FAQ and terms of service, read 2026-12-14). On the free plan
    with no card, a search sentence and the three phrases drafted from a CV may be kept and used
    to train Voyage's models. Anthropic deletes API inputs within 30 days and does not train on
    them by default. `/about`'s two retention slots stay empty until he decides: say it plainly
    (the CTO's recommendation) or add a card and opt out (the terms say free tokens may then be
    void). The match form's words need the same sentence. Not found on Voyage's pages: how long
    it keeps inputs.
  - *Query-embedding tokens are recorded nowhere.* `crawl_runs` holds what crawls and `pnpm embed`
    spend; the service's query embeddings are not in it, so the ceiling of 11a bounds a lower
    bound. 11a states the daily maximum at the search limit; a counter is a later PR if the
    number is not small.
  - *GitHub Actions minutes:* 139 runs and about 408 minutes between 2026-12-12 18:34 UTC and
    2026-12-14 01:00, 37% of it the second run on `main` after each merge. The free allowance is
    2,000 a month (assumed; the plan was not readable). Nothing changed yet: the remaining PRs
    fit December at this size. Look again if the month passes 1,200.
  - *PR 4c's follow-up and every later embedding run* need `VOYAGE_TOKEN_CEILING` once 11a is
    merged, and the pilot database gets 11a's migration from the CTO after run 6 ends, not before.
- **Carried from PR 10d (2026-12-13):**
  - *PR 10b's list, added:* `matchClientFromEnv` returns the real client (one place). The line in
    `src/app/match/page.tsx` that asks `matchAvailability` with the visitor's address cannot run
    until a client exists, so no test holds it: 10b adds one that runs the page's own wiring
    against a real limiter, as PR 9c did for the sentence reader. The CV / Job pair and the marked
    part of a passage also wait for 10b.
  - *The public `message` field of a refusal changed* to the handoff's words (`words.ts` is now the
    one source for the page and the server). No client reads it but this page.
  - *Cancel's "x of 3 used"* is worked out in the page from the count it arrived with, once a step
    line has been seen. The server does not confirm it. If the count ever disagrees with the next
    visit's, this is where to look.
  - *`/_not-found` is prerendered*, so its header link to `/match` follows the environment of the
    build, not of the request. Check it on the first deployment with a client (PR 1b or 10b).
  - *Rule for reviews:* a mutation that stops the file from compiling is not a kill. The CTO's
    script now marks a failed suite as invalid. And a test state that ends in the same words with
    or without the guarded line (here: a stream that simply stops) does not hold that line.
- **Carried from PRs 11a, 10g and 5f (2026-12-14):**
  - *Before any crawl or embed from today's `main`:* the database needs migration 0001 and the
    command needs `VOYAGE_TOKEN_CEILING`. The pilot has neither yet; the CTO applies the migration
    when run 6 ends. A restart of run 6 before that uses the code from before #59.
  - *The cap and the match limit disagree:* $2 a day against a reservation of $0.60 to $1.28 per
    answer gives about 12 matches a day, not 30. Decided with PR 10b's measured numbers.
  - *For the frontend engineer, after 5f and 10b:* `/eval`'s "questions that moved" lists a
    question whose two answers swapped places as "from ranks 1, 2 to ranks 1, 2"; the CV / Job
    pair and the marked part of a passage on `/match`.
  - *Rules for the CTO:* commit named paths only, after reading `git status`; an agent resumed
    after a brief-only hand-back creates its own worktree first; a test built on data that
    differs per build runs on N fresh builds before merge.

