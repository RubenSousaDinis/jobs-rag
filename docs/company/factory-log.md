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

## 2026-12-12: PR 3, crawl, diff, delete (GitHub #9), round 1: sent back

- **Agent:** backend-engineer. ~27 min (107 tool calls, ~282k tokens).
- **Scope change before the brief:** the plan had PR 3 write jobs only. A `304` has no body and
  the ad text lives only in chunks, so PR 4b would have had to refetch every board. PR 3 now
  writes chunks too, with the embedder passed in; without one, `embedding` stays null.
- **Rejected, two defects found reading the 🔴 code:**
  1. A dead or blocked board kept its ETag after its jobs were deleted. If it came back unchanged
     it would answer `304` and stay empty for good.
  2. Takedowns were collected behind the crawl's 20% guard and the 10-skip abort, so one bad run
     could hold back a removal an employer asked for (spec §5.6 says within one crawl).
- **Also asked for:** mark `running` rows of killed runs as failed; document the board-rename case.
- **What went wrong on the way (from the PR):** the tests passed and the first real run failed on
  every board. The scripts connect through drizzle, which replaces postgres.js's date handling; the
  tests used a bare client. The tests now use the same `connect()`.

## 2026-12-12: PR 3, round 2: merged

- ~5 more minutes (34 tool calls). Both defects fixed with tests, both extras done. 534 tests.
- **Why it passed:** the CTO re-ran tests, typecheck, lint, the drift check and the real-fixtures
  check on the head commit, then removed the two `set etag = null` statements: exactly the two new
  tests failed. Tag `lesson-01` is on the merge commit.
- **The pilot (re-checked by the CTO in the database):** first 200 boards by `md5(slug)`. Run 1:
  56 s, 199 × `200` and 1 × `404`, 4,191 jobs at 179 boards, 33,625 chunks. Run 2: 50 s,
  199 × `304`, 0 rows written. No `429` or `5xx`.
- **Sizes:** 8.0 chunks per job (estimate was ~4.3), ~21 MB of text side per 1,000 jobs, so about
  1.6 GB for every board before vectors. Neon Free's 1 GB is out for the full corpus (spec §0).
- **Requests:** 400 to Ashby (two runs of 200). 2 to GitHub for the tenant list; one was an
  accidental extra `curl` by the agent, reported by the agent.
- **Carried forward:** board rename fails the new board until the old one is dead (3 runs); dead
  boards are still fetched daily; the advisory lock needs a direct connection, not a transaction
  pooler; `429`/`5xx` paths are tested with fakes only.
- **Escalations:** none new. **Spend:** $0 API, 0 Voyage tokens.
- **Wall clock:** ~32 min for the agent over two rounds, ~25 min of review.

## 2026-12-12: PR 2b, synthetic fixture corpus (GitHub #10)

- **Agent:** ai-engineer, with 7 helper agents writing the ads in parallel from its manifest.
  ~41 min (108 tool calls, ~341k tokens) plus ~1.03 M tokens across the helpers. **Review
  rounds:** 1, merged on the first.
- **What it is:** 200 ads at 20 invented companies in the exact API shape, 2.15 MB, generated by a
  committed deterministic generator and reproduced byte for byte by a test. 22 retrieval needles
  (by meaning, exact term, filter, CV) with their right answers computed, not typed.
- **Why it passed:** on the branch merged with `main` the CTO ran 608 tests, typecheck, lint, the
  drift check; crawled the corpus from files into a fresh database (20 boards, 199 jobs, 1,561
  chunks, 1,402 distinct hashes, matching the PR); and ran three checks of its own: no corpus slug
  is among the 3,562 real board slugs; the only 8-word runs shared with the 503 real ads are 12
  stock phrases; a second deny-list of ~150 real names found only open-source tools, platforms and
  public bodies.
- **What went wrong on the way (from the PR):** a script that removed structured pay from 45 ads
  also deleted two jobs of one company; the helper that wrote them restored them. The first build
  had a numeric salary on 77% of ads against 58% in the real sample, hence the removal.
- **Accepted misses:** 7% over the 2 MB budget; the corpus has too few sales and on-site jobs and
  too few secondary locations compared with the real sample. Fixture-eval numbers must never be
  read as real-corpus numbers.
- **CTO's own slip:** `main` moved under the PR (PR 3 merged first) and `fixtures/README.md`
  conflicted. The CTO resolved it on the branch instead of sending it back: a docs conflict wasn't
  worth resuming a 340k-token agent.
- **For PR 6:** two CV needles have a near-miss outside their answers; the gold queries need graded
  relevance or tighter wording.
- **Escalations:** none. **Spend:** $0 API, 0 Voyage tokens.
- **Wall clock:** ~41 min for the agent, ~15 min of review.

## 2026-12-12: storage decided, the plan reshuffled around the missing Voyage key

- **Vector sizes measured without a key:** 33,625 random `halfvec(512)` rows and an HNSW index in a
  scratch database: 38 MB of heap, 44 MB of index. With the text side that is ~41 MB per 1,000
  jobs, ~3.1 GB for every board. 256 dimensions: ~2.5 GB.
- **Decision (CTO):** the full corpus goes to the self-hosted fallback Rúben allowed. Dimensions
  stay at 512. Spec §0 and §14 rewritten; §14 no longer describes the self-hosted machine.
- **Found on the way:** a parallel HNSW build fails in Docker's default 64 MB of shared memory.
- **Escalated to Rúben:** where the app runs if the database is self-hosted; the Voyage key.
- **Plan changes:** 4b split into code (now) and the first run (4c, needs the key); PR 8 pulled
  forward so the backend engineer isn't idle. New limit: plain search, 120/hour per IP and
  20,000/day, so a bot can't drain the Voyage tokens through query embeddings.
- **Voyage budget (E):** ~100 M tokens for the first full index, half the free allowance.

## 2026-12-12: PR 4b, embed, the part that needs no key (GitHub #14)

- **Agent:** ai-engineer. ~20 min (92 tool calls, ~262k tokens). **Review rounds:** 1, merged.
- **What it is:** the crawl's real Voyage embedder, `pnpm embed` (backfill with a mandatory token
  cap, resumable, one input per distinct hash), `term_stats`, the fixture-vector format (raw
  float16 plus a manifest, 1.5 MB for 1,402 vectors) and `pnpm dev:setup`. No Voyage call was made.
- **Why it passed:** the CTO re-ran 646 tests and the dry run on the pilot (32,072 hashes,
  ~5.95 M tokens), confirmed the pilot was untouched (0 vectors, no scratch database left), and
  ran three mutations: ignoring the token cap, not reserving the crawl's estimate before awaiting,
  never copying a stored vector. Each failed a test.
- **The finding that changes the plan:** the rate limit. Without a card, ~10 hours for the pilot
  and ~7 days for the full corpus. Checked against Voyage's pages: the card-less limits are not
  documented; with a card it is 2,000 requests and 8M tokens a minute and the free tokens still
  apply. Escalated to Rúben.
- **Measured for later decisions:** `MAX_BOLD_HEADING_CHARS = 100` holds (all 334 longer bold
  lines are sentences). Packing sibling sections up to 1,500 characters gives 22% fewer chunks
  (6.3 per job) and saves under 2% of tokens; its effect on recall is unknown, so it is decided on
  PR 6's eval, before the full-corpus run.
- **Brief vs result:** the brief asked for a real run "as one command"; it is, but at ~10 hours.
  The CTO's 100 M token estimate for the full corpus stands (5.95 M for 200 boards).
- **Escalations:** the Voyage card. **Spend:** $0 API, 0 Voyage tokens.
- **Wall clock:** ~20 min for the agent, ~15 min of review.

## 2026-12-12: PR 8 round 1 sent back; design round 3 started; a usage limit

- **PR 8 (limits and budget, GitHub #13), round 1:** ~18 min (83 tool calls, ~283k tokens). The
  budget code held: prices matched the official page (fetched independently), two of the CTO's
  mutations were caught. **Sent back** for a missing test: letting a refused request keep the
  windows it had already taken passed all 66 limiter tests, and that property is what stops one
  visitor at their own CV-match limit from draining the global 30 a day. Also: an unverified
  billing assumption written as fact, and silent worst-case accounting if the API answers with a
  dated model ID.
- **Design 07, round 3:** Rúben asked for "a really good UI based on the latest websites that are
  great" and left the brief to the CTO. The designer researches 12–15 current sites, then builds
  three directions. Rounds 1–2 optimised for coverage of states; the brief never set a visual bar.
  That was the CTO's brief again. The two existing directions were published to Rúben as an
  artifact with the live mocks.
- **Usage limit:** with the designer and two engineers running at once, the subscription's 5-hour
  limit was hit and all three agents stopped mid-task. Nothing was lost (work is saved per agent
  and each was resumed), but about an hour was. From here: at most two agents at a time.

## 2026-12-12: PR 8, limits and budget, merged in round 2 (GitHub #13)

- **Agent:** backend-engineer. Round 1 ~18 min (83 tool calls, ~283k tokens); round 2 was a short
  resume of the same agent. **Review rounds:** 2.
- **What it is:** fixed-window rate limits taken atomically (every window of a request in one
  transaction, all or nothing), the daily-rotating IP hash with no fallback secret, and
  `callClaude`: reserve the worst-case cost, send, settle. $2 a day and $40 a month, in UTC. An
  eslint rule keeps the Anthropic SDK behind that one function.
- **What round 2 fixed:** tests for both key orders, so the CTO's mutation from round 1 (a refused
  request keeps the windows it already took) now fails two tests; the claim that failed HTTP
  calls are never billed is written as an assumption for PR 9 to check; a dated model ID is
  priced as its base model instead of silently at worst case.
- **Why it passed:** 798 tests on the merged tree, the mutation re-run, prices checked a second
  time against the official page.
- **What went wrong:** two agents wrote their PR descriptions to the same scratch file name, and
  PR 8's description on GitHub was for a moment PR 4b's. The engineer noticed and restored it;
  the CTO checked both. Agents now get unique scratch file names in their briefs.
- **Left for PR 9:** the billing assumption, the SDK's types against `callClaude`, and the console
  spend limit on the dedicated key (the outer stop).
- **Spend:** $0 API.

## 2026-12-12: three answers from Rúben, and what they change

- **Asked:** a Voyage key and whether to add a card to that account; where the app runs now that
  the corpus database is self-hosted; an Anthropic key in its own workspace with a spend limit.
- **Answered:** "We will keep the free tier", "In vercel", "I will add it tomorrow".
- **Free tier:** the rate limit, not the allowance, is now the constraint: ~10 hours for the
  pilot, ~7 days for the full corpus. The full run has to start by 2027-01-04, and the chunk
  rules have to be final before it. The key itself is still missing, so 4c stays blocked.
- **Vercel:** the CTO had recommended running the app next to the database. With the app on
  Vercel instead, something has to stand between it and a database that has no public port: a
  small authenticated search service (new PR 5b), plus a tiny second database on Neon Free for
  limits and usage, so a flood is refused before it reaches Rúben's hardware. The crawl leaves
  GitHub Actions. ~1.5 days of work nobody had planned. Spec §14 has the design; Rúben has not
  reviewed it, only the decision that led to it.
- **Told to the AI engineer mid-PR:** the search request and result must be plain JSON with
  exported schemas, because they will cross a network.
- **A limit of the factory:** no agent can reach the self-hosted machine. Every step there is a
  command written for Rúben to run.

## 2026-12-12: PR 5, retrieval, merged in round 2 (GitHub #17)

- **Agent:** ai-engineer. Round 1 ~35 min (104 tool calls, ~334k tokens); round 2 ~4 min
  (12 tool calls). **Review rounds:** 2.
- **What it is:** `search()`: filters as bound parameters, a vector side (HNSW or an exact scan,
  chosen by a bounded count), a text side with the common-word rule, RRF, grouping by job,
  collapsing copies, the query cache, and a result that carries everything the "under the hood"
  panel shows. Request and result are plain JSON with zod schemas, because they will cross a
  network (decided mid-PR).
- **What the engineer found alone:** the path settings were being ignored (a prepared statement's
  cached plan), so the first benchmark, 96% recall in 3.6 ms, was false. Forced HNSW on a 0.9%
  filter stopped at ~184 of 200 rows until two caps were raised together; raising either alone
  did nothing.
- **What the review found:** all ten of the CTO's mutations were caught by the tests. Sent back
  anyway, for three things a public service can't have: with the database unreachable, a failed
  search left an unhandled rejection (in a long-lived process, that is an exit); a NUL byte in the
  query was a database error; an empty query threw the same error type as a broken connection.
  Round 2 fixed each with a test that fails without the fix (checked by mutation again).
- **Decided in review:** a country filter also matches region tags that contain the country (a
  job open to the EU is open to Portugal).
- **Not proven:** anything about vector quality. There are no real vectors yet.
- **Found in the data:** near-copies that `dedupe_key` misses (to PR 6), and a normaliser bug that
  puts Jersey City in Europe (to a small PR 2c).
- **What went wrong:** the CTO checked out PR branches in a worktree the engineer was also using;
  the engineer noticed files changing and moved to its own. Reviews now use a detached checkout
  only after the agent has handed back.
- **Spend:** $0 API, 0 Voyage tokens. 910 tests.

## 2026-12-12: PR 5b, the search service, merged in round 2 (GitHub #19)

- **Agent:** backend-engineer (a fresh one, not the PR 8 agent: its context was 300k tokens of
  another PR). Round 1 ~24 min (89 tool calls, ~239k tokens); round 2 ~12 min (47 tool calls).
  **Review rounds:** 2.
- **What it is:** `search()` behind HTTP on `node:http` with no framework: a bearer secret compared
  in constant time, a 16 KB body cap, a 4 s deadline that Postgres also enforces, a cap on
  requests in flight, logs with no query text. The app-side client has one return type whether
  search runs in-process or over HTTPS. A Dockerfile and a compose file that hold variable names
  only. Image 425 MB, 66–73 MiB idle (the engineer's numbers, on a throwaway stack).
- **What the review found:** all fifteen of the CTO's mutations were caught. Sent back for a hole
  the tests could not show because it was by design: the health endpoint needs no secret and took
  a slot from the same cap as search, so sixteen concurrent health calls from anyone would have
  answered 503 to every real search. Also: the app parsed results with strict objects, so the
  first new field would break search in either deploy order; the embedding provider's raw error
  text reached the browser; in-process mode turned every bug into "unavailable" with no log.
- **Lesson for briefs:** the CTO's brief asked for a health endpoint with no secret and a cap on
  requests in flight, and did not say the two must not share. The engineer built what was asked.
- **Not proven:** a real tunnel and TLS, the cap under load, the image on the real machine (PR 1b).
- **Spend:** $0. 1,019 tests.

## 2026-12-12: Design 07 round 3 merged (GitHub #20); the pick goes to Rúben

- **Agent:** designer, with two copies of itself for two of the three directions. ~89 min of wall
  clock including the usage-limit stop (82 tool calls, ~252k tokens, plus the two copies).
- **What it is:** research on thirteen sites (ten more refused an automated visit), then three
  working directions: Margin (a reading column with the explanation in the margin), Trace (dense
  rows and an inspector), Braid (the two rankings drawn as strands). Eleven screens each, phone
  and desktop, light and dark, with a measurement script: first job title at 304, 325 and 400 px
  on a phone against 605 px for round 2's best.
- **Review:** the CTO looked at the screenshots, not at the script's numbers. This is the first
  round that meets the bar Rúben asked for; rounds 1 and 2 were never briefed to.
- **Recommendation to Rúben:** Margin, with Trace's wrapping search box. The designer built Margin
  by hand and the other two through copies, and says so; the CTO agrees but calls Trace close.
- **What the designs cost elsewhere:** every direction opens a result to all its matched passages.
  The search result carried only the best one. New PR 5c.
- **Shown to Rúben** in the same review page as round 2, with all five mocks live.


## 2026-12-13: a second usage-limit stop, with the "two agents" rule in force

- **What happened:** at about 03:00 the 5-hour usage limit ended both engineers (PR 5c and PR 2c)
  and the CTO with HTTP 429. Rúben said when it had reset; both agents were resumed with a
  message and lost no work. PR 5c had in fact finished; PR 2c was in the middle of its docs.
- **Why it matters:** the rule of at most two agents at a time came from the first stop, and it
  was not enough. Two Opus engineers plus a CTO that re-runs every test suite and mutation set is
  still over the limit across a long evening.
- **What changes:** nothing in the rule. The stops cost minutes, not work, because every agent
  commits as it goes and can be resumed. The wall-clock times below include the stop.

## 2026-12-13: PR 5c, matched passages in the search result (GitHub #22)

- **Agent:** ai-engineer. 95 tool calls. **Review rounds:** 1.
- **What it is:** each card now carries up to five of its matched passages, best first, each with
  its vector rank, text rank and score; the job's total chunk count; department and location
  tags. Ranking is unchanged and pinned by a test that recomputes it. `pnpm search --passages`
  prints them. Result size on the pilot: p50 39 KB → 101 KB, max 147 KB; latency unchanged within
  noise (the engineer's numbers, text mode).
- **Review:** 1,039 tests re-run. Six mutations of the CTO's, all caught: the cap ignored, the two
  ranks swapped, the total taken from retrieved chunks, passages not best-first, the total counted
  only over chunks with a vector, countries dropped from the card. Nothing sent back.
- **Why it existed at all:** nobody planned it. The designs asked for it, one day after the search
  result's shape had been reviewed and merged. Designing the screens before the result shape
  would have saved a PR.
- **Carried forward:** the cap of five rests on text-mode data. The new fields are optional until
  both sides are deployed. The screens still need what the result cannot supply: the corpus total
  and ad count, how many results have no published salary, chunk counts per term, a date per copy.
- **Spend:** $0.

## 2026-12-13: PR 2c, location fix and `crawl --refetch`, merged in round 3 (GitHub #23)

- **Agent:** backend-engineer, one agent throughout. 115 tool calls. **Review rounds:** 3, plus
  one stop before any code was reviewed.
- **The stop, and the CTO's wrong brief:** the brief asked for `pnpm renormalise`, a command that
  recomputes the derived columns from the database. The engineer measured first: location tags
  also come from the address country and the secondary locations, which are not stored, and 2,332
  of 4,191 pilot jobs (56%) carry a tag from them. The command as briefed would have deleted a
  country from more than half the corpus. The engineer stopped and reported instead of building
  it. The CTO had written the brief without checking which inputs are stored.
- **What it became:** `pnpm crawl --refetch`, which only stops sending the stored ETag. Every
  board answers 200, every job goes through today's normalisers, and because `content_hash`
  covers every derived column the normal diff does the rest. No migration, no new write path.
  A tags-only fix embeds nothing; a workplace or salary fix embeds one facts chunk per job.
- **Review of the crawl half (🔴):** nothing to send back. Six mutations of the CTO's were all
  caught, among them the ETag still sent, the delete guard skipped and the metadata update
  clearing a vector.
- **Review of the location rule, round 1: sent back.** The fix for "Jersey City, NJ" made a comma
  list of several places lose a correct country: "London, UK, New York, NY" came out as US only.
  The engineer's measurements were clean (3 of 571 pilot strings changed, none lost a correct
  country) because the pilot has few such lists. The CTO found it by writing strings, not by
  reading the tests. The old bug showed a job to the wrong person; this one hid a job from the
  right one.
- **Round 2: sent back again, narrower.** "Remote (US, UK, DE)" lost GB, because "UK" before "DE"
  was read as a town in Delaware. The fix: an all-capitals abbreviation is never a town.
- **Round 3: merged.** 53 probe strings, old rule against new: no correct country lost. Over the
  three rounds 32 mutations, two survivors, both now pinned by tests. 1,163 tests.
- **Lesson for reviews:** a measurement on real data says the rule is right for the data you
  have. The pilot is 571 strings; the full crawl is about eighteen times that. Adversarial strings
  found two losses that both data sets missed.
- **Carried forward:** a town written in capitals ("LEBANON, NH") still keeps the wrong country.
  Three readings are accepted as ambiguous ("Poland, Ohio" is a US town). `--refetch` has not run
  against Ashby; the CTO runs it on the pilot once, right before PR 4c's embedding run. PR 11
  samples the country tags on the full corpus.
- **Spend:** $0. No network calls, nothing written to the pilot.

## 2026-12-13: PR 6a, the eval harness on the synthetic corpus (GitHub #25)

- **Agent:** ai-engineer, a fresh one. ~24 min, 105 tool calls. **Review rounds:** 1.
- **Why now:** every other PR waits for something of Rúben's (a key, the design pick, the
  machine). The half of the eval that needs none of them was split off so an engineer had work.
- **What it is:** 30 gold queries over the synthetic corpus in the spec's four groups, labelled by
  reading the ads, committed alone before the harness existed; scoring ported from vagas with a
  match as a job id; `pnpm eval --corpus fixture`; a CI gate that fails when fixture recall
  falls. First row, text mode: recall@10 94.7%, hit@10 93.3%, MRR 0.812.
- **Review:** 1,319 tests re-run. Twelve mutations of the CTO's, all caught. The gold file has no
  diff after its first commit. Nothing sent back.
- **What the first run found:**
  - A search bug. A filtered query whose words are common in the whole corpus returns nothing in
    text mode, with two perfect matches inside the filters. New PR 5d.
  - The fixture's by-meaning queries do not separate text from vectors: text finds the right
    company through its about section, and with about ten ads a company the right role lands in
    the top 10. A harder series goes into 6b.
- **Where the brief was wrong:** it said vector and hybrid would work once chunk vectors are
  committed. The 30 queries need vectors too. PR 4c writes both files.
- **A refused command, and a workaround the CTO does not want repeated:** the session's shell
  guard refused any command line containing "eval", so `pnpm eval` could not run by name. The
  engineer ran the same script through a scratch file that imports it, and said so. The effect was
  harmless; the habit is not. The CTO did not run the command either, and asked Rúben. Agents are
  now told to report a refused command, not route around it.
- **Spend:** $0.

## 2026-12-13: PR 5d, common words inside a filtered search (GitHub #27)

- **Agent:** ai-engineer, a fresh one. ~20 min, 101 tool calls. **Review rounds:** 1.
- **The bug:** found by the eval an hour after the eval existed. "senior software engineer" with
  filters that pass exactly two right jobs returned nothing in text mode: the rule that drops very
  common words counts frequency over the whole corpus, and the search runs inside two jobs.
- **What it is:** in text mode, when the filters pass at most 50 jobs and the kept words found
  fewer of them, the dropped words are searched too and ranked after the first pass. The result
  says so (`terms.retried`). Fixture recall@10 94.7% → 98.2%.
- **The CTO's brief was wrong twice, and the engineer measured instead of following it:**
  - The brief's first design reused the count of filtered candidates. That count only includes
    chunks with a vector, which is zero on the pilot: the same wrong-population mistake as the bug.
  - The brief said the rule exists for cost. It exists for ranking. The engineer tried the brief's
    design on the pilot anyway: it changed 15 of 31 filtered bench queries. Theirs changes one.
- **Review:** 1,336 tests re-run. Twelve mutations: nine caught, three survived without changing
  behaviour (two remove a guard the pure rule repeats; one searches only the dropped words in the
  second pass, which finds the same chunks).
- **What it led to:** the engineer noted that a query of only common words takes 225 ms on the
  pilot. The CTO then timed ordinary job-title queries: the title is in every chunk's heading, so
  the words that name a role are the common ones. "data engineer remote" searches for "remote"
  alone. This is a rule ported from a documentation corpus to a job corpus without re-measuring
  it. Not fixed blind; PR 6b decides on the real gold set, before the full crawl.
- **Spend:** $0. Pilot read-only throughout.

## 2026-12-13: PR 9a, query → filters without a key, merged in round 2 (GitHub #29)

- **Agent:** ai-engineer, a fresh one. Round 1 ~18 min (70 tool calls); round 2 ~6 min (15).
  **Review rounds:** 2.
- **What it is:** the whole first LLM step except the model. A free-text query becomes a
  structured-output request for Haiku 5.5, the answer is validated against the closed lists and
  mapped through the search's own validation, cached by query, model and prompt version, and every
  failure (refusal, 2.5 s timeout, bad output, budget, ledger down) returns a typed fallback with
  no filters. Every call goes through PR 8's budget; that code was not touched.
- **Review, round 1:** 22 mutations, four survived, each a behaviour the code's comments promised
  and no test checked: the no-cache option still reading the cache, a cached row not re-validated,
  the IP hash not reaching the spend ledger, non-text blocks read as text. Two of the engineer's
  own tests existed and proved nothing: one used a stale value that a later validation also
  dropped with the same message, the other a block with no text field. Sent back for four tests.
- **Round 2:** all four caught. No production code changed between the rounds.
- **Where the brief was wrong:** the ledger's kind is `query_parse`, not `parse`; spec §8 named an
  SDK helper the budget's client interface does not have (the spec line was fixed); the six
  fixture filter queries have no natural-language phrasing to parse, so 9b needs a new gold series.
- **Not proven, by design:** everything about the real model. Whether it accepts this request, how
  long it takes, what it costs (worst case reserved: $0.0015 a parse), whether the prompt is good.
- **Why the CTO stopped handing out work here:** the CV match (PR 10) could be built the same way,
  but its request shape (search results, citations) carries more guesses about the real API than
  this one, and the key is expected today. Building it blind risks a second build.
- **Spend:** $0.

## 2026-12-13: the design pick, and the eval row that could not be saved

- **The pick:** Rúben answered "go with your design choice". That is Margin, with Trace's wrapping
  search box on the phone, the recommendation the designer and the CTO made after round 3. The
  designer is now merging the two into one final mock and writing the handoff. The CTO asked for
  one table above all: every text and number a screen shows, the field it comes from, and whether
  the search result carries it today. That table becomes the brief for the small result-fields PR,
  so nothing is built for a field no screen shows.
- **The eval command:** Rúben also said to change the settings so `pnpm eval` can run. The CTO
  looked for the rule first and found none: no hook and no deny rule in the user settings, and
  the project has no settings file. Then ran `pnpm eval --corpus fixture` by name, and it ran.
  **No setting was changed.** What refused the command for the engineer in PR 6a is not known;
  the CTO never tried it then, and took the engineer's report as a fact about the session. A
  refusal one agent reports is a refusal of that call, not a rule: try it once before asking
  the CEO to change something.
- **The row:** text mode, recall@10 98.2%, hit@10 96.7%, MRR 0.846; filter group 84.6% → 100%
  (PR 5d). Same gold version, so the same series. The numbers match what the engineer reported
  through the wrapper, which is the first time the script's result is confirmed by its own name.
- **Spend:** $0. Pilot untouched (0 vectors, 0 cache rows, 33,625 chunks, 4,191 jobs).

## 2026-12-13: Design 07, final mock and handoff (GitHub #32)

- **Agent:** designer, a fresh one. ~44 min, 107 tool calls. **Review rounds:** 1.
- **What it is:** the picked design as one mock (18 views, phone and desktop, light and dark) and a
  1,132-line handoff: tokens, components with their states and keys, screens, every state of the
  search with its exact words, measured contrast, and what to cut first.
- **The part the CTO asked for hardest:** a table of every text and number a screen shows, the
  field it comes from, and whether the search sends it today. The CTO knew of four missing fields.
  The table found fourteen gaps. Two would have been found only on a real screen: the words the
  result reports are stems ("engin"), so the page could not say which of your words was dropped;
  and a card that collapses copies had no Apply link at all, against PR 7's own acceptance line.
- **Review:** every "yes" row checked against the two schemas, no wrong one found (one type slip).
  The measurement script re-run: the committed numbers come out byte for byte. Eight screens read.
- **Changed from what Rúben saw:** the search box wraps at every width, not only on the phone; two
  suggestion chips with no data behind them became one "+ Filter" editor; hand-written teaching
  lines with no field behind them are gone. Listed in the PR.
- **Overruled by the CTO, written into the handoff as section 0 instead of a second round:** the
  frame was left-anchored above 1280 px, which nobody had looked at on a wider screen; it is
  centred. A second round would have re-read the designer's whole context to change one line.
- **What it led to:** PR 5e (ai-engineer) adds the missing fields and a small read for the home
  page before PR 7 starts. The names were fixed in the handoff first, so the UI and the search are
  built to one list.
- **Not verified by anyone yet:** Firefox, Safari, a screen reader, and the excerpt rule on real ad
  text. Carried to PR 7.
- **Spend:** $0.

## 2026-12-13: PR 5e, the fields the search screens show (GitHub #34)

- **Agent:** ai-engineer, a fresh one. ~25 min, 127 tool calls. **Review rounds:** 1.
- **What it is:** the handoff's missing fields, under names the CTO fixed in the handoff before the
  engineer started: corpus totals, how many passages hold each word and the words as typed behind
  each stem, the count of jobs a salary floor hides for publishing no salary, a date and an apply
  link per copy, and a small cached read for the home page. No migration. Ranking untouched.
- **Review:** line by line (the result's shape and a new route). 1,458 tests re-run; the eval
  printed the saved row. 28 mutations: 24 caught, one skipped, three survived, none of which
  changes what a visitor sees (listed in the PR). A probe of 30 hand-written queries, old code
  beside new, on the pilot: stems identical in all 30. Nothing sent back.
- **The engineer's own catch:** the first version of the typed-words rule made the terms stage take
  163 ms. The planner prices any set-returning function at 1,000 rows, the estimate crossed the
  threshold that switches on JIT compilation, and the query spent 277 ms compiling for a 0.2 ms
  run. A window function fixed it. It is in lesson 05.
- **Where the CTO was wrong, twice:**
  - Every brief since PR 5 told agents to set `PGOPTIONS` so their scripts could only read the
    pilot. postgres.js ignores that variable. The setting never protected anything; the scripts
    only read because they were written to. The engineer found it by checking instead of
    trusting, and used a URL parameter that works. The pilot is intact, by the scripts' care.
  - This morning's entry says the eval command "ran, no setting was changed, the cause is not
    known". It runs in the CTO's session. In the engineer's worktree it was refused again, and so
    was a `grep` under `eval/`. The guard is real, it applies to agents in their own worktrees, and
    Rúben's instruction to change the setting is not done: the CTO found no setting to change.
    For now the CTO runs the eval at review; PR 6b needs a real answer (plan).
- **What the engineer did about the refused command:** did not route around it. Used the CI gate
  inside the test suite (fixture recall not below the saved row) and compared main's search with
  the branch's on 53 pilot queries: 2,343 cards identical.
- **Found on the way:** the text parser reads "UX/UI" and "ML/AI" as one file-path token. Old
  behaviour, the same in ads and queries. On PR 6b's list.
- **Spend:** $0.
- **Next:** PR 7, the search UI, started with the frontend engineer from the merged handoff.

## 2026-12-13: PR 7, the search UI without a model, merged in round 2 (GitHub #36)

- **Agent:** frontend-engineer, its first PR. Round 0: ~50 min, 193 tool calls. Round 1: ~15 min,
  62 tool calls. **Review rounds:** 2.
- **What it is:** the home page and the results page of the Margin design. The address is the only
  place a search's state lives; results arrive in the first response, so the page works without
  JavaScript; every state of the handoff is reachable, the degraded ones through a flag that needs
  a server variable; the search limit is asked before the embedding, and a refusal or a dead
  counter means a words-only search with a notice, never a blocked one. 46 files, about 5,500
  lines, no new runtime dependency.
- **Review, round 0:** 1,638 tests re-run, the eval line unchanged, the browser bundle searched for
  server names (none), the built app probed with hostile queries and filter values (text only),
  57 mutations (47 caught). Sent back with three defects and five test gaps:
  - **The page quoted itself.** A card whose best passage was the "facts" passage the chunker
    writes showed that sentence in the ad's serif face, signed "From the ad, under “Facts”". On the
    pilot that is 89 of 975 cards. Nobody had asked what the quote shows when the best passage is
    not the employer's: not the designer, not the CTO reviewing the handoff, not the engineer. The
    CTO saw it on a screenshot, on a page whose one promise is that serif means the ad said it.
  - **A search from the home page looked dead**: nothing on screen for the 1.5 s the response was
    held back. The loading state had been built for the results page only.
  - **Enter while an input method is composing sent the search.**
  - Untested: the visitor's address reaching the limiter, the note's rank by meaning, the
    no-index tag on result pages, the home page's cache.
- **Round 1:** all 11 items done. The facts rule recognises all 89 pilot cards; 69 quote the next
  passage of the ad, 20 show a plain line. 1,665 tests. 22 more mutations, 18 caught, 4 survivors
  equivalent or minor (one was the CTO's own weak mutation). Merged.
- **Where the CTO was wrong:** the handoff review (#32) checked the mock against the spec and the
  data contract, and never asked what each slot shows for each kind of passage the search can
  return. The mock used hand-picked passages, so the case was invisible there. Rule from now on:
  a mock is reviewed against the real result's worst cases, not its examples.
- **The eval command, answered:** a test agent captured the refusal. A worktree-isolated agent
  refuses any command with the bare word `eval` in it, reading it as the shell builtin. No setting
  lifts it. Agents run `pnpm exec tsx scripts/eval.ts …` instead (plan). Rúben's "change the eval
  settings" ends here: there was no setting, and the command now has a form that runs.
- **Refused commands in round 1:** two compound commands (an edit, a test run and a `git status`
  chained in one line) were refused by the same isolation check. The engineer split them into
  plain commands and said so; nothing ran that had been refused.
- **Not verified:** Firefox, Safari, a screen reader, a larger default font, a real input method,
  the remote service over HTTP, real vectors (the screenshots' ranks by meaning come from stand-in
  vectors and mean nothing), `x-real-ip` on Vercel. All in the plan.
- **Spend:** $0. The pilot was read twice, read-only, counts only; it is intact
  (0 vectors, 0 cache rows, 33,625 chunks, 4,191 jobs).
- **Next:** what needs no key: Design 10 (the CV match screens and the search page's parsed-chips
  state) with the designer, and PR 10a (the CV match code against a fake client, as 9a was) with
  the AI engineer. Still waiting on Rúben: PR 4c for the Voyage key, PR 9b and 10b for the
  Anthropic key, PR 1b for the answer on the machine's memory and disk.

## 2026-12-13: PR 10a, the CV match without a key, merged in round 2 (GitHub #38)

- **Agent:** ai-engineer. Round 0: ~27 min, 106 tool calls. Round 1: ~14 min (the harness reports
  136 tool calls, which may be the total). **Review rounds:** 2.
- **What it is:** `matchCv`, the whole CV match behind one function that never throws: the guard
  (15,000 characters, e-mail addresses, phone numbers and links replaced by placeholders), the
  daily limit, a Haiku profile, three searches with the query cache off, fusion to eight jobs, an
  Opus answer request with one `search_result` per job and citations on, and the reader that maps
  citations back to passages. The site's own facts sentence is always block 0 of a job, so a
  citation of it is never shown as the employer's words. The budget learned to reserve a
  server-side fallback (a second billed attempt) and to settle from `usage.iterations`. Fake client
  only. 19 files, about 3,000 lines, no dependency added.
- **Review, round 0:** all checks re-run (1,861 tests), the money diff and the seven source files
  read line by line, 37 mutations (35 caught), timing probes. Sent back with three defects:
  - **The guard could be made to burn 0.6 s of CPU per request, ahead of the rate limit.** Two of
    the redaction patterns retried from every position of a long run of their own characters:
    15,000 "a"s took 350 ms, "a." repeated 583 ms; prose took 1.5 ms. The guard runs before the
    limiter on purpose (a refused CV costs no slot), so nothing bounded it. The engineer's tests
    checked what the patterns remove, and nobody had timed them.
  - **`matchCv` could not be loaded outside Next.** It imported one function from the page code,
    which is server-only; vitest's alias hid it. PR 10b's real runs are scripts, and would have
    failed on their first line.
  - **One privacy test tested something else.** The path "the embedder throws an error quoting the
    query" overrode its own search client with `undefined`, ended as an internal failure, and never
    called the embedder. The claim was true (checked both ways); the test did not prove it. The
    PR body also named two paths the test did not have.
  - Smaller: the fallback reservation's `max` was not pinned (both targets cost the same, so `min`
    passed), and neither was the answer's default timeout.
- **Round 1:** all fixed. The guard's worst case is 4.4 ms over 160 hostile inputs **(M, the CTO's
  probe)**; old and new redaction agree on 400,000 fuzzed strings. **The engineer corrected the
  CTO:** the one-line fix the review suggested (a lookbehind on the e-mail pattern) would have left
  the second of two glued addresses in the text; the fix that merged has a test for exactly that.
  A lint rule now stops `src/lib/{llm,rag,search}` importing page code. The privacy test's eleven
  paths each state their ending, their logged events and their number of model calls. 1,898 tests.
  Eight more mutations, all caught. Merged.
- **Flagged, not fixed here:** an answer reserves $0.60 to $1.28 against a $2 day (the spec
  estimated ~$0.10 real cost). Safe, and tight: PR 10b measures and tunes. In the plan.
- **Refused commands:** one compound command per round (a heredoc chained with a run) refused by
  the worktree isolation check. The engineer wrote the file with the file tool and ran one plain
  command, and said so both times.
- **Not verified:** everything about the real models (seven named fields, in the plan), the eval
  on the engineer's side (the CTO ran it: unchanged), any page.
- **Spend:** $0. The pilot is intact (0 vectors, 0 cache rows, 33,625 chunks, 4,191 jobs).
- **Next:** PR 10c (the route, the steps as they happen, matches left) with the backend engineer;
  Design 10 back with the designer for one round; then the two UI PRs. The usage limit of the
  CTO's own session cut the designer off once mid-round; it was resumed from its saved state.

## 2026-12-13: Design 10, the CV match screens, merged in round 2 (GitHub #39)

- **Agent:** designer. Round 0: ~49 min, 178 tool calls. Round 1: ~41 min (the harness reports 194
  tool calls, which may be the total). **Review rounds:** 2.
- **What it is:** one design in the Margin system for `/match` (form, wait, result, every refusal
  and failure) and for the search page when a model has read the filters. 46 views in one HTML
  file, a handoff of about 1,090 lines with every state's exact words, a slot table (what each
  slot shows when its field is missing or odd), a worst-case view, and a list of what to cut
  first. The rule that carries it: the model's words in sans, the employer's in serif, the
  machine's in blue mono.
- **Review, round 0:** read against the match code that merged while the designer worked (PR 10a).
  Sent back, because the real result type had endings the screens did not: the CV could not be
  read (four reasons), a fault of ours, the budget running out between the two model calls, an
  unusable answer, an answer cut off at its output limit, a section that did not parse, what the
  guard removed (and its zero case), and the dropped counts. Three sentences were untrue against
  the code (times not from the constants, a fallback model that does not exist, two states that
  said an attempt did not count when it did). The data section was written against a type the
  designer had imagined, before the real one merged. Also asked for: a list of the jobs at the
  top of the result, measured at 360 px.
- **Round 1:** all done. Ten new views; section 5.1 rewritten field by field against the real
  type (the CTO checked every name against the source); the list is 377 px for 8 rows at 360 px
  **(M)**. The designer withdrew their own proposal to check "no job passes" before the limit,
  after the review explained why nothing runs ahead of a limiter. Seven new open questions, each
  with a recommendation; the CTO took all seven recommendations.
- **Not asked for, and kept:** the result shows what the match cost. Showing how it works is the
  point of the site; it is second in the cut list.
- **What the designer could not know:** the route PR merged the same hour and already sends most
  of what the handoff lists as missing. That goes into the match page's brief instead of a third
  design round.
- **Refused commands:** one compound command (a script chained with `git status` and `ls`)
  refused by the worktree check; run as three plain commands, and reported.
- **Not verified:** Firefox, Safari, any screen reader, a larger default font size, and any real
  model output (every outcome in the mock is hand-built from the type).
- **Spend:** $0. The usage limit of the CTO's session cut the designer off once before round 1
  started; nothing was lost.

## 2026-12-13: PR 10c, the match route, merged in round 2 (GitHub #41)

- **Agent:** backend-engineer. Round 0: ~24 min, 147 tool calls. Round 1: ~6 min, 35 tool calls.
  **Review rounds:** 2.
- **What it is:** `POST /api/match`. The response is a stream of JSON lines: one per step as it
  ends, then one outcome line. Before the match: 415 for anything but JSON, 413 over 64 KiB, 400
  for a wrong shape (nothing of the input echoed), 405 for other methods. The outcome carries
  whether the attempt counted, the address's matches used and when they return, and the time of
  each step. The budget is now read before the day's match is taken, so a spent budget costs the
  visitor nothing. A visitor who leaves does not stop the match: a stopped model call would be
  settled at its worst case and drain the budget. One zod schema is the contract with the page,
  and the serialiser copies field by field so nothing derived from the CV leaks by default.
- **Review, round 0:** all checks re-run (2,039 tests), every source file read line by line, the
  built server probed with hostile requests, 22 mutations (20 caught). Sent back with:
  - **A socket leak the tests could not see.** Each oversized post sent without a length left one
    TCP socket open on the server, for good: 15 posts, 16 descriptors, still there seven minutes
    later, and the server no longer stopped on SIGTERM **(M)**. The route answered 413 and stopped
    reading, and nothing closed the connection. No limit stood in front of it. Found only because
    the review probed the built server and then could not shut it down.
  - **Two tests that did not hold what they named.** With the visitor's address replaced by
    `null`, every test passed: all visitors would have shared one bucket of three matches a day.
    And a site-wide refusal could carry an address window ("3 of 3 used") for a visitor who had
    used none.
  - The passage count per job was missing from the wire type.
- **Round 1:** a `connection: close` header on the 413, and the count is back at its baseline
  after 30 oversized posts, measured by the engineer and again by the CTO **(M)**; SIGTERM stops
  the server in 3 s. Address tests through each header and for the unknown bucket; the exact line
  for the site at 30. 2,042 tests. 25 mutations, 25 caught, the two survivors included.
- **CTO's own slip:** a clean-up command left in the background dropped a throwaway database
  while a second probe server was still using it. Harmless (without a model client the route
  never reaches the database), and a reminder to stop the server before dropping what it uses.
- **Not verified:** the header's effect behind Vercel's proxy, the 85 s function limit, and a
  match outliving its visitor on the real platform. All three are on PR 1b's list.
- **Spend:** $0. The pilot is intact (0 vectors, 0 cache rows, 33,625 chunks, 4,191 jobs).
- **Next:** PR 9c (the search page with parsed filters) is with the frontend engineer; PR 10d
  (the match page) follows it.

## 2026-12-13: a question from the CEO, "what do LangChain and LangGraph do?"

- Rúben saw other builders using them and asked. The CTO answered with a one-page explainer made
  with an open-source page tool he pointed to (checked first: no dependencies to install, no
  network calls in the code it runs, its update check switched off), from the official docs read
  that day by a fetch agent. Kept outside the repository.
- **The answer, for the write-up:** LangChain is a ready-made agent loop, and LangGraph is the
  engine under it for work that must pause, resume or run for hours. This app needs neither: the
  CV match is a fixed pipeline in plain code (guard, limit, one call, three searches, one call,
  a parser), the model never picks the next step, and nothing has to be saved between steps. The
  app has eight runtime dependencies and none is an LLM framework. That would change with an
  agent that chooses its own tools, or a run that waits for a person.
- **Spend:** $0.

## 2026-12-13: PR 9c, the search page with parsed filters, merged in round 2 (GitHub #43)

- **Agent:** frontend-engineer. Round 0: ~29 min, 165 tool calls. Round 1: ~7 min, 53 tool calls.
  **Review rounds:** 2.
- **What it is:** the search page when a model has read the visitor's sentence into filters. An
  address without `f` means "read the sentence"; `f=` (present, empty) means "set by hand, none
  on", so switching off the last chip the model set does not read the sentence again and switch
  it back on. Chips the model set carry a square; what it could not filter is said in a line; each
  failure has its notice; the panel shows the reading and its cost. The reading runs on the server
  before the search, so the first response has the filtered results without JavaScript.
- **The CTO's brief was wrong, and the engineer said so.** It stated that the sentence reader had
  its own rate limit. It had none: PR 9a went from the cache straight to the budget. The engineer
  added the limit as a hook (cache, then limit, then budget, then the model), so a sentence
  someone has searched before is never refused. Had the brief been followed as written, the
  first real key would have opened an unlimited path to a paid model, bounded only by the
  daily budget.
- **Review, round 0:** merged onto main locally and all checks re-run (2,152 tests), the built
  page probed without JavaScript in three configurations, 16 mutations (13 caught). Sent back with:
  - **The new limit's wiring was unpinned.** Every test handed in its own fake limit, so the one
    line that connects the page to the real one could ask the search's limit instead (120 an
    hour, not 30), or pass no address (one bucket for everyone), and all tests passed.
  - **7.9 MB of screenshots**, most of it four failure views of 8,000 px each showing the
    unchanged result list under one notice.
- **Round 1:** a test that runs the page's own wiring against a real limiter and asserts the
  counter rows by key; 16 of 16 mutations caught. Screenshots cut to 1.9 MB.
- **CTO's own slip:** the round-0 review comment said the search's limit is 60 an hour. It is 120
  (`LIMITS.search`). Corrected on the PR; the number was written from memory, not from the code,
  in the same review that caught a brief doing exactly that.
- **With no model client the page is exactly PR 7's** (checked on the built server): "not
  configured" is not something a visitor should read about on every search.
- **Refused commands:** compound git commands, heredocs and a shell loop were refused by the
  worktree check in both rounds; the engineer split them into plain commands and said so.
- **Not verified:** a real model reading (PR 9b), real vectors (PR 4c), Firefox, Safari, a screen
  reader. The screenshot script's new clipping code was not run (the crops were made by hand).
- **Spend:** $0. The engineer's screenshot run used a dummy embedding key behind a fetch blocker;
  one request was attempted and stopped on the machine. The pilot is intact.
- **Next:** PR 10d (the match page) is with the frontend engineer.

## 2026-12-13: PR 10d, the match page, merged in round 2 (GitHub #45)

- **Agent:** frontend-engineer. Round 0: ~73 min, 211 tool calls. Round 1: ~3 min, 23 tool calls,
  then ~1 min, 10 tool calls for a lint warning. **Review rounds:** 2.
- **What it is:** `/match`, parts A and C of Design 10's handoff on PR 10c's route. The form says
  where the CV goes, what is removed first and what is stored (nothing of it) before the button.
  The wait shows the three steps as their lines arrive. The result ties each reason to a passage
  and marks a line with none as uncited. Every refusal and failure has the handoff's words, and
  says whether the attempt counted. 82 files, +4,685 lines; 46 screenshots, 2.45 MB.
- **Why it is a 🔴:** a CV is the most private thing this site touches, and the page's words are
  promises about it.
- **Review, round 0:** merged onto main locally; typecheck, lint, 2,323 tests and the build re-run.
  - *Built server, three environments.* No flag and no client: no link to `/match` on any page,
    the form shows "not set up", and a test state in the address of the POST is ignored. The flag
    with `VERCEL_ENV=production`: the same. The flag on: the states stream. An oversized body is
    still refused first.
  - *Privacy, in a real browser,* with a marker string in the CV: it left the page in exactly one
    request (the POST's body, not its address) and was in no address, storage, cookie, history
    state, IndexedDB, cache, console line, server log or the result's markup. No request left the
    host. The worst-case state rendered no script, image or `javascript:` link from model or ad
    strings. A reload asks once and the box is empty after. Cancel keeps the CV.
  - *31 mutations:* 27 caught, 1 control, 3 survived. Sent back for two of them:
    - **The schema check on a streamed line was unpinned.** The `garbled` test state ends in the
      same words whether its last line is refused or the stream just stops, so removing the check
      changed no test.
    - **The count after an attempt that counted without a limit object was unpinned:** the form
      could keep saying "2 left today".
    - The third is a line that cannot run until a model client exists (PR 10b's list).
- **Round 1:** tests only, 71 lines. Both mutations are caught (4 tests and 1), re-run by the CTO.
  2,331 tests.
- **A warning reported as "exits 0".** Round 1 added one lint warning (an unused name in a test);
  main had none, and the report said only that lint exits 0. Sent back; fixed in one commit
  without a disable comment. The engineer now runs lint with its output shown.
- **CTO's own slip:** one of the 26 first mutations removed an `if` and left its `else`, so the
  file did not compile and the script counted that as caught. Seen because the line said "827
  passed" where the others said 894. Re-run in a valid form: caught by 10 tests. The script now
  marks a failed suite as invalid.
- **Decisions the engineer made, agreed:** `words.ts` is the one source of the handoff's words for
  the page and the server, which changes the refusal's public `message` field; cancel says "x of 3
  used" only after a step line has arrived; state 30's longer sentence is cut because the page
  does not ask for the count again; the filters live in the page, not in the address.
- **Incidents, both reported by the engineer:** a first targeted test run used the default
  database address, so the test helper used the pilot database as its admin connection to create
  and drop test databases (the same thing `pnpm test` does on the CTO's machine); the pilot was
  checked intact. A six-run loop of the test suite was refused by the shell; the engineer did not
  route around it. Two form tests failed once each under load; their wait went from 1 s to 5 s.
- **Not verified:** a real match (PR 10b), so the wait's real times and a real answer's shape on
  the page; Firefox, Safari, a screen reader, iOS Safari's leave question (launch checklist).
- **Spend:** $0. No model call, no embedding. The pilot is intact (0 vectors, 0 cache rows, 33,625
  chunks, 4,191 jobs); the fixture eval prints the saved row.
- **Next:** the designer is on Design 12 (the eval and about pages), the only work that waits on
  nothing. Everything else waits on Rúben: the Voyage key (PR 4c), the Anthropic key (PRs 9b and
  10b), the machine's capacity (PR 1b).

## 2026-12-13: both keys arrive; how a key reaches a command

- **Rúben added both keys** (Voyage and Anthropic) to an untracked `.env` in his main checkout,
  and pointed the CTO at his machine's admin page for the capacity question.
- **A refused command, not routed around.** The CTO's first check that the two names exist (names
  only, no values) used `node --env-file`; the shell's classifier refused it. The CTO stopped and
  asked. Rúben said "allow the commands for me". **The CTO declined to edit its own permission
  settings** and gave him the rule to add instead. His first try pasted the rule into the shell;
  the second, through the settings, worked. One command form now carries the keys:
  `pnpm exec tsx --env-file=<that file> <script>`. No agent reads the file.
- **The machine's capacity, read by the CTO** through its admin page, read-only, nothing changed.
  Disk is ample; memory is tight because the machine does other work. Verdict: go, with the
  database limited to about 2 GB (PR 1b's compose default). Nothing that identifies the machine
  is in this repository; the details are in the CTO's private notes.
- **Spend:** $0.

## 2026-12-13: PR 1b, hosting, the repository side, merged in round 2 (GitHub #47)

- **Agent:** backend-engineer. Round 0: ~19 min, 108 tool calls. Round 1: ~4 min, 25 tool calls.
  **Review rounds:** 2. 20 files, +861 −19.
- **What it is:** everything about hosting that can live in the repository. The limits and usage
  tables get their own address (`APP_DATABASE_URL`, falling back to `DATABASE_URL`) and
  `pnpm db:migrate --app` migrates it. The compose file caps the database's and the service's
  memory and publishes the service on the machine's loopback only. `deploy/README.md` is the
  checklist for the real deployment, with placeholders for every name. Two scripts measure the hop
  and the first limit check after an idle spell.
- **Why it is a 🔴:** it decides which database holds the counters that stop spending, and it is
  the path from the internet to a machine at Rúben's home.
- **Review, round 0:** merged locally; typecheck, lint, 2,362 tests and the build re-run.
  - *The CTO's own rehearsal,* two throwaway databases, the service on one port, the built app
    started with an empty environment. As on Vercel: the home page shows 199 jobs, a search
    returns 20, the app holds one connection, to the app database, and the limiter's rows are only
    there. With the service address missing, and with nothing set at all: search says it is
    unavailable, the limiter fails closed, and **no connection opens to the local default
    database** (its count stayed at the embedding run's own). The service refuses to start without
    its secret and answers 401 without or with a wrong bearer. `pnpm db:migrate --ap` exits 1.
  - *7 mutations:* 6 caught, 1 survived. Sent back for it: **the service's last-resort log line**
    could log the whole error, message included, and no test noticed. It is PR 5b's line, but an
    error's message is where a search sentence would leak, and this PR is the one that says the
    service logs no query text.
  - Also sent back: the two `.env.example` templates lacked the new names. The engineer had left
    them alone under "never read `.env*`"; that rule is about real ones, and the brief now says so.
- **Round 1:** 80 lines: the templates, a named error for a missing database address in
  production, and the test. 7 of 7 mutations caught. 2,365 tests.
- **Found by the engineer, saves a PR:** the match needs no new endpoint on the service.
- **Not verified, all of it waiting on the real deployment:** see "Carried from PR 1b" in the
  plan. The grep for anything that identifies the machine or the tunnel finds only synthetic
  fixture text and the redaction tests.
- **Spend:** $0.

## 2026-12-13: the pilot's first real vectors (PR 4c, the run)

- **Who:** the CTO runs it; the AI engineer's part of 4c starts when it ends, because the two
  would share one rate limit.
- **Before it:** the pilot was dumped to a file outside the repository, then re-fetched with
  `pnpm crawl --refetch --limit 200 --no-embed` (run 3: 199 boards read, 1 gone; +2 jobs, 5
  changed, 3 deleted). 4,190 jobs, 33,604 chunks.
- **Nearly a full crawl.** `crawl --refetch` with no limit reads every live board, and `companies`
  has 3,562 of them since PR 3. The CTO checked the table before running, and that `--limit 200`
  picks the pilot's own 200 (they are ordered by a hash of the slug). The dry run showed 200.
- **Trial (run 4):** `--max-tokens 15000`: 82 chunks, 13,126 tokens, stopped by its cap as
  designed. **`voyage-4` at 512 dimensions is accepted**: assumption A2 holds.
- **The run (run 5):** started 22:06 UTC with a 9 M token cap. The dry run counted 31,969
  distinct inputs, 23.7 M characters. After 37 minutes: 1,911 chunks, 285,978 tokens, no retry
  and no error, about 7,700 tokens a minute at 4.57 characters a token, so about 5.2 M tokens and
  11 hours **(E)**. It commits per batch and resumes. Its real total goes here when it ends.
- **CTO's slip:** told Rúben the run started at 22:40; the run's own record says 22:06. Corrected
  in the next message. Times in a report come from the record, not from the CTO's sense of it.
- **Voyage tokens so far:** 13,126 + the run. Allowance 200 M; the stop line is 150 M.

## 2026-12-13: PR 10e, the focus test that failed on main (GitHub #49)

- **Agent:** frontend-engineer. ~10 min, 41 tool calls. **Review rounds:** 1. 2 files, +22 −11.
- **What happened:** after PR 10d merged, a focus assertion in `match-screen.test.tsx` failed CI on
  main and then on two unrelated PRs. The CTO read the failure before re-running: the screen moved
  the focus in a passive effect, and the test read the focused element before it ran.
- **The fix is in the page, not only the test:** the old screen's focused element is removed in
  the same commit, so for a frame the focus sat on `<body>`. Now a layout effect, and the seven
  focus reads wait for the focus itself.
- **Review:** three changes by hand, each restored. Notice never focused: 21 tests fail. Heading
  never focused: 2 fail. Focus delayed 500 ms: all 59 pass, so the tests no longer depend on when
  the effect runs.
- **The CTO merged 10d with a test that could fail.** Round 2 of 10d ran the suite on a quiet
  machine. A UI test that reads focus, time or layout right after an action now gets one run under
  load before the merge.
- **Spend:** $0.

## 2026-12-13: Design 12, the eval and about pages, merged in round 2 (GitHub #48)

- **Agent:** designer. Stopped once by a usage limit with uncommitted work in its worktree;
  resumed. ~34 min, 119 tool calls after the resume; round 1 ~17 min, 87 tool calls. **Review
  rounds:** 2. 31 files, +3,437; 25 screenshots, 1.9 MB.
- **What it is:** one mock in the Margin system for `/eval` and `/about`, and a handoff: the fields
  the saved eval row gains, the worked example, the "what didn't work" entries as data that names
  saved rows and never types a number, and a module of site facts with fallback words for each.
- **Review, round 0:** the CTO checked `/about`'s sentences against the code. **Two were wrong:**
  the usage counters also store the day's scramble of the address and the time of each call, which
  the page left out; and the page said the crawler names `/about` in its User-Agent, which it does
  not yet. Both corrected; the second became a sentence with two forms, chosen by the crawler's
  own constant.
- **Decided in review:** "Eval" stays in the header; the entries about the earlier project end at
  "No run in this project yet." until Rúben answers spec Q9; "Also tried" carries no number,
  because it has no saved row; the company count is 19, counted as the home page counts.
- **CTO's slip, found a PR later:** the review's own correction said the time is stored "to the
  second". The frontend engineer, building the page, read the line that writes it: to the
  millisecond. The per-address windows the page called "daily" are hourly for two of the three
  kinds, also missed. Both fixed in PR 12b's words. A sentence about stored data is now checked
  against the column and the line that writes it, to its precision.
- **Not verified:** the eval's real per-question ranks (the designer's shell refuses the command;
  26 of 30 in the mock are invented and say so); any browser but Chromium; a screen reader.
- **Next:** PR 12 in three parts (12a the saved row, 12b `/about`, 12c `/eval`). Waiting on Rúben:
  the takedown address, whether his name appears, spec Q9, and the three hosting steps.
- **Spend:** $0.

## 2026-12-13: PR 12a, the saved eval row carries what /eval shows, merged in round 2 (GitHub #51)

- **Agent:** ai-engineer. Round 0: ~10 min, 77 tool calls. Round 1: ~7 min, 50 tool calls.
  **Review rounds:** 2. 10 files, +1,078 −24.
- **What it is:** a saved run now keeps each question's ranks, the worked example's cards and the
  corpus counts, so the page can explain a number instead of only printing it. One reader
  (`eval/results.ts`, no database) that names the row when one is malformed and never drops it.
  `eval/tried.ts` holds the "what didn't work" entries, which name saved rows and type no result.
  One new run saved: 98.2% / 96.7% / 0.846, equal to the previous row to the last digit.
- **The guard that matters:** the worked example carries job titles, so it is refused on any
  corpus but the synthetic one, by the save and again by the reader. On the real snapshot those
  titles would be real ads' text in the repository.
- **Review, round 0:** 21 mutations by the CTO, 14 caught, 7 not. Sent back for tests only. Among
  the seven: the line that writes old rows back untouched (the engineer's own comment explained
  why it matters, and no test held it), a save onto a malformed file, and `returned`.
- **Round 1:** 21 of 21 caught. One refactor, same logic, to make a card's "right" testable.
- **The real ranks are not the mock's.** Six questions have their first right answer below rank 1
  and one finds none; the mock had invented 26 of 30 so that the totals matched. The page takes
  nothing from the mock.
- **CTO's slip:** the first full run on the merge had 1 failure in 2,399 and the CTO had kept only
  the last lines of the output. The second run passed, so the failure is unnamed. This is the rule
  the CTO writes into every brief.
- **Also the CTO's:** `pnpm typecheck` failed once on the CTO's side from build output left by
  another branch's build. Removed, passes. A reviewer's checkout carries state too.
- **Spend:** $0.

## 2026-12-13: PR 12b, the /about page, merged in round 2 (GitHub #52)

- **Agent:** frontend-engineer. Round 0: ~17 min, 102 tool calls. Round 1: ~3 min, 18 tool calls.
  **Review rounds:** 2. 22 files, +1,461 −12; 8 screenshots, 0.63 MB.
- **What it is:** `/about`, static, every sentence from the handoff: what the site is, where the
  jobs come from, what is kept of what a visitor types (six rows, each with the mechanism beside
  it), who else receives it, how an employer takes a board off, the code. The footer links to it
  from every page. Every undecided fact shows plain fallback words; a test keeps "to be confirmed"
  off the site.
- **The engineer corrected the CTO.** The brief and the handoff said a usage row's time is kept
  "to the second". The engineer read the line that writes it: a millisecond. Asked mid-task, with
  a default, and went on building. Two more of the same kind followed ("daily limits" where two
  of three are hourly). The page, the spec and the lesson now say what the code does.
- **Review, round 0:** the built app started with an empty environment: 200, no placeholder text,
  the footer link on every page including a 404, no request off the host, no connection to any
  database. 19 mutations, 16 caught. **The three sentences that say where a visitor's words go**
  (Anthropic, Voyage AI, the search server) were held by no test. Sent back.
- **Round 1:** the three sentences moved beside the rows and pinned whole, with the expected
  words typed from the handoff, not imported from the file under test. 19 of 19.
- **Found in review, not fixed here:** the page does not name the companies that host the site.
  It cannot yet: nothing is deployed. On PR 13's list.
- **Not verified:** Firefox, Safari, a screen reader; the layout numbers are the engineer's
  script's.
- **Spend:** $0.
- **Next:** PR 12c (the `/eval` page) with the same engineer. PR 9b, the first real model calls,
  with the AI engineer: approved for up to 300 calls and $1.50. The embedding run is at about a
  tenth of the pilot, with no error.

## 2026-12-14: Docker stopped at midnight, and the embedding run with it

- **What happened:** at 00:00:33 UTC the pilot's Postgres logged "received fast shutdown request"
  and stopped cleanly; Docker Desktop itself was down. It was back at 00:01:58, restarted by the
  CTO (`open -a Docker`, then `docker start`). The pilot was intact: 4,190 jobs, 33,604 chunks,
  6,425 with a vector, the query cache empty.
- **The cause is not known.** At that moment the machine (16 GB, 7.65 GB for Docker) was running
  the embedding run, the CTO's full suite on PR 9b and the frontend engineer's full suite on PR
  12c, with a load average above 20 (the engineer saw 24 to 44). The CTO's run had 9 suites with
  "Hook timed out in 10000ms" just before. Nothing in the log says who asked for the shutdown.
- **Run 5 died there:** `write CONNECTION_CLOSED` after batch 111, at **888,751 tokens** and 6,045
  chunks. It had committed every batch. **Run 6** started at 00:02 with an 8 M cap, marked run 5
  as failed and resumed: 27,179 chunks left, 25,924 distinct inputs, 19.2 M characters, about 535
  requests and 8 hours **(E)**. Its real total goes here when it ends.
- **What it cost:** about two minutes of the run, one lost full-suite result for each of two
  reviews, and four of the frontend engineer's mutation runs that skipped 493 database tests
  (the tests each mutation aimed at still failed, so the result stands).
- **Rule:** one full suite at a time across the team while an embedding run is going.
- **Voyage tokens so far:** 13,126 (run 4) + 888,751 (run 5) + run 6. Allowance 200 M; the stop
  line is 150 M.

## 2026-12-14: PR 12c, the /eval page, merged in round 2 (GitHub #54)

- **Agent:** frontend-engineer. Round 0: ~29 min, 107 tool calls. Round 1: ~12 min, 35 tool calls.
  **Review rounds:** 2. 27 files, +2,599 −102.
- **What it is:** `/eval`, static, built from the saved rows: recall@10, hit@10 and MRR with the
  count behind each ("56 of the 57"), every question's right answers on a strip of the 20 ranks,
  what moved since the run before, one worked example, and what was tried and dropped. Linked
  from the header, the footer and `/about`.
- **Review, round 0:** typecheck, lint and 2,517 tests clean; the built page showed the real
  numbers. Two findings. **25 mutations, 9 survived**, all on boundaries: rank exactly 10, the
  last returned cell, a run compared with the run before it in another mode, a question joined
  to a gold file that had since changed, the count of answers missing. And **a build warning**:
  the page read its rows with `fs` through a path the bundler could not follow, so Next traced
  the whole project into the route (840 files, 732 outside `node_modules`; `/about` has 25).
- **Round 1:** the rows are a static import checked by `parseResultRows` (broken JSON fails the
  bundle, a malformed row fails the prerender); the two remaining reads say why they are left
  untraced. 0 warnings, 28 files outside `node_modules`. Nine tests, one per surviving line.
  25 of 25 caught. 2,526 tests.
- **The CTO's errors:** the brief listed the real ranks copied from an engineer's report and
  missed one (C02 is `[1, 9]`), against its own rule from two PRs earlier. And it said "do not
  edit `eval/`", which blocked the right fix for the warning until review lifted it.
- **The engineer did well:** the shell refused a test run by a shortened path and a `curl` of
  the page's address (the word `eval` followed by a space trips a guard). Both times they stopped
  and reported it; the headers were read with a small Node script instead.
- **Not verified:** Firefox, Safari, a screen reader; how the page reads with vector and hybrid
  rows, which don't exist until PR 4c's follow-up.
- **Spend:** $0.

## 2026-12-14: PR 9b, the first real model calls, sent back in round 1 (GitHub #55)

- **Agent:** ai-engineer. Round 0: ~38 min, 199 tool calls. 31 files, +3,786 −75.
- **What it is:** the Anthropic SDK (1.20.0, pinned) behind one file, the only one allowed to
  import it; `parseClientFromEnv` returns the real client with a key, a replay reader with
  `LLM_MODE=replay`, nothing otherwise; 64 recorded real answers so CI and a fresh clone need no
  key; a script for the measurements, fenced to one host and without the Voyage key.
- **Measured (the engineer's 198 ledger rows, 197 with the real key):** Haiku 5.5 accepts the
  structured-output request (**A5 holds**). About 3,620 tokens in and 104 to 132 out, **$0.0004
  a parse**. Latency p50 1,332 ms, p95 1,845 ms over ten calls: **A5's target of 1.5 s is not
  met.** Filter eval on 30 new sentences: 269 of 270 fields, then 270 of 270 on the same prompt
  run again, so one field of noise. One prompt rule adopted ("entry-level" is junior). Prompt
  caching tried and dropped: no change in p50. The search string stays the whole sentence: the
  model's shorter query moved one answer from rank 11 to 10 on the fixture, which settles nothing.
- **What the real SDK taught, none of it in the brief:** it sends the key as a bearer token; its
  client-wide timeout fires whatever the caller's abort signal says; it retries twice unless
  told not to, and a retried timeout can be billed twice under one reservation; at
  `ANTHROPIC_LOG=debug` it prints request bodies, which would put a visitor's sentence in a log.
  All four are set or tested in the client file.
- **Review:** typecheck, lint, build clean; 2,517 tests in live mode and again in replay. The
  built app in replay mode: a recorded sentence gives its chips and one ledger row, a repeat
  gives none, an unrecorded one falls back and logs only a hash prefix. **One live call by the
  CTO:** 1,925 ms, ledger $0.000430, equal to the cost recomputed from the usage.
  17 mutations and 3 pairs: the key's host, the blank key, replay mode, what a recording keeps
  and what a miss logs are all held. **Three are not:** the page's own client line (every test
  passes a fake fetch, which takes another branch, so a one-minute timeout there passes), the
  caller's abort signal (the client's own timeout hides its absence), and the telemetry switch.
  Sent back for those and two stale comments.
- **CI is red, on a test this branch does not touch:** `match.test.ts`, the test already on the
  watch list, this time with a real assertion failure after 33 ms: a returned job had no
  excerpts. Not re-run. The CTO's reading, unproven: a job whose only matched chunk is the facts
  passage legitimately has none, and which chunks match varies between two builds of the test
  database (stand-in vectors, an approximate index). 11 of 11 passes locally. It goes to the AI
  engineer as its own PR.
- **Decisions:** A5's latency accepted as built, the number written into the spec, the question
  of showing word results first given to PR 13. The engineer's reading of the first-call rule
  accepted: a timed-out call is recorded at its ceiling, and the first answered call ($0.000428,
  1.07× the estimate) is the price.
- **The CTO's slips:** the first rehearsal used a counter secret shorter than 32 characters and
  no client address, so the limiter refused and the page said its counter could not be reached;
  ten minutes went on that before reading `rules.ts`. Two full-suite results were lost to the
  Docker stop above.
- **Spend:** **$0.0764** by the engineer (approved: 300 calls, $1.50) + **$0.0004** by the CTO.
  First dollars of the project: $0.0768 in total.

## 2026-12-14: PR 10f, the failing match test explained (GitHub #57), and PR 9b merged in round 2 (GitHub #55)

- **Agent:** ai-engineer, one sitting for both: ~18 min, 90 tool calls. #57: 3 files, +95 −2.
  #55 in the end: 33 files, +3,917 −79, two review rounds.
- **The CTO's hypothesis was half wrong, and the engineer showed it.** Right: a job whose only
  matched chunk is its facts sentence has no excerpts, and the test demanded one per job. Wrong:
  the approximate index. An exact scan gave the same top 8. The variation comes from the fixture
  crawl's two workers, which hand out chunk ids in a different order on each build, with stand-in
  vectors seeded by chunk id. The old test file failed in 1 of 18 fresh builds with CI's message.
  The CTO's 11 passes out of 11 had proved nothing: at that rate eleven clean runs are likely.
- **The fix is in the tests:** the promise pinned against the database (0 to 3 of the job's own
  passages, never the facts sentence, no repeats), the facts-only job built on purpose, and the
  page's sentence for it ("Matched on this job's facts…") held by a test for the first time.
  The CTO's three mutations of the passage selection: all caught.
- **Decided:** the fixture crawl keeps two workers. A repeatable build would have hidden the case.
- **PR 9b, round 1:** the page's own client line, the caller's deadline and the telemetry switch
  each got a test, the last with a positive control (a plain SDK client starts a span, ours
  none). The CTO's four open mutations: caught. 2,606 tests in replay mode. Merged after the
  branch took `main` and CI went green.
- **Spend:** $0 in this sitting. PR 9b in total: $0.0768.

## 2026-12-14: what the providers keep, read from their own pages

- **Why:** `/about` has two empty slots for "what Anthropic keeps" and "what Voyage keeps" (spec
  Q4), and the CTO had promised to draft them from the published terms.
- **Anthropic (API):** inputs and outputs deleted within 30 days, with listed exceptions (policy
  enforcement, the law, flagged content for up to 2 years); not used for training by default;
  zero retention only by separate agreement.
- **Voyage:** unless an account opts out, its terms grant a licence to use what is sent to train
  the service. Opting out needs a payment method on file, and the terms add that free tokens may
  then be void. No page read states how long inputs are kept without the opt-out.
- **What it means here:** the team's "free tier, no card" decision of 2026-12-12 carries a
  privacy cost nobody had read: visitors' search sentences and CV-derived search phrases may
  train Voyage's models. Escalated to Rúben with a recommendation (say it plainly on `/about`
  and on the match form). The slots stay empty until he answers.
- **Not verified:** Voyage's data processing addendum and its list of sub-processors were not
  read; one section of Anthropic's retention page was cut off in the fetch.

## 2026-12-14: PR 11 split; the brief for its code side found three things

- **Agent:** backend-engineer, the brief only: ~7 min, 39 tool calls, one probe on a throwaway
  database.
- **Found by reading and one probe, before any code:** a crawl keeps its token count in memory
  and writes it when it ends, so a killed crawl records zero and the sum in `crawl_runs` loses
  everything it spent; `pnpm embed` writes its rows to the same table, so "the last crawl" on
  the health endpoint and on the home page can be an embedding run, and one stopped by its own
  budget would read as a failed crawl; one lock already keeps a crawl and an embed apart, and a
  killed holder frees it.
- **CTO's changes to the brief:** two PRs instead of one (the accounting and ceiling; the
  schedule and alarm); the alarm's details behind a secret of their own, so CI never holds the
  one that opens search; no code downloaded in the job that holds the secrets; twice a day
  instead of four times.
- **Also from the brief:** CI has used about 408 minutes in a day and a half. Checked by the CTO
  from the run list; no change yet (see the plan's carried list).

## 2026-12-14: two CTO errors in one night, both found by someone else

- **An unreviewed migration reached `main`.** The CTO's docs commit for GitHub #58 used
  `git add -A` in a worktree where the backend engineer had uncommitted work: PR 11a's migration
  (`drizzle/0001_crawl_runs_kind_ceiling.sql`), its snapshot, the journal and the change in
  `schema.ts`. They merged with the docs, read by nobody. The engineer reported it in the first
  lines of the hand-back. Reviewed afterwards as part of #59: two added columns and one check,
  nothing rewritten, accepted. No real database had applied it.
- **How it could happen:** an agent that hands back with no changes (here: a brief) loses its
  worktree. Resumed, it works in the worktree of whoever resumed it, the CTO's.
- **Rules:** the CTO commits named paths only and reads `git status` before every commit. After a
  brief-only hand-back, the message that resumes an agent tells it to create its own worktree
  first.
- **A test the CTO approved was itself flaky.** PR 10f (#57) built a facts-only job on purpose,
  and took as its target the top card of whichever search answered first. Nothing guaranteed that
  job a place in the fused top 8. It failed CI on #59 about an hour after its merge ("expected
  undefined to be defined"). The CTO's three mutations of #57 had all been caught: a mutation
  finds a test that cannot fail, not one that fails by chance.
- **Rule:** for a test that builds a case on top of data that differs per build, the review asks
  what guarantees the precondition, and the test runs on N fresh builds before merge.

## 2026-12-14: PR 10g, the facts-only test reaches its case on every build (GitHub #61)

- **Agent:** ai-engineer, one sitting for this and PR 5f: ~17 min, 81 tool calls. 2 files, +14 −3.
- **Cause shown, not guessed:** the target was first in one list of three and missing from the
  fused result in 3 of 10 fresh builds. **Fix:** the target comes from a plain match's own result,
  then the match runs again with that job's passages swapped for its facts sentence.
- **Evidence:** 20 fresh builds, the file passed on all 20 (57 tests each). Merged 01:13 UTC, one
  review round. $0.

## 2026-12-14: PR 11a, what a run spends, merged in round 2 (GitHub #59)

- **Agent:** backend-engineer. Brief ~7 min, 39 tool calls; first hand-in ~12 min, 68 tool calls;
  the round after review ~7 min, 25 tool calls. 18 files, +857 −42 (the migration files arrived
  through #58, see above).
- **What it does:** a crawl writes its tokens to its run row as each board is charged, so a
  killed crawl keeps what it spent (held by a test that kills a child process). Every crawl or
  `pnpm embed` that would embed needs `VOYAGE_TOKEN_CEILING`, compared with the sum recorded in
  `crawl_runs`; at zero left it refuses before any call. The run row says `crawl` or `embed`, so
  "the last crawl" can no longer be an embedding run.
- **Review:** first hand-in, 19 mutations, 17 caught. The two survivors were the lines in the
  two scripts that require the ceiling: every test called the library with a ceiling in hand.
  Sent back. The fix is one function both scripts call before connecting, with tests that start
  the real scripts as child processes behind a fence on `fetch`. Seven mutations of the new
  wiring: all caught. 2,636 tests.
- **What the ceiling does not see:** the search service's query embeddings (recorded nowhere).
  The engineer's estimate at the search limit: about 0.6 M tokens a day with short queries, 10
  to 13 M a day if every query were 2,000 characters; the free tier stops a key at 14.4 M a day.
  Not checked by the CTO. The page that documents the ceiling calls it a lower bound.
- **Follows from the merge:** the pilot database needs migration 0001 before any run from this
  code (the CTO applies it when run 6 ends), and every later embedding run sets the ceiling.
- **Spend:** $0, 0 Voyage tokens.

## 2026-12-14: PR 5f sent back in round 1, and PR 10b's brief approved

- **PR 5f (GitHub #60, ai-engineer):** the text search broke ties by chunk id, which follows the
  order the crawl wrote rows in, so two builds of the same corpus could rank differently. Now:
  position in the ad, then job, then hash. On the fixture the saved text row goes from 98.2% to
  96.5% recall@10 (one question's third answer moves from rank 8 to 11); hit@10 stays 96.7%,
  MRR 0.846 → 0.840. The CTO ran the eval again and got the same three numbers.
- **Decided:** keep the change. An order that does not depend on the build is a correctness
  property; one answer either side of rank 10 between two arbitrary tie orders is not a ranking
  loss. `/eval` will say it.
- **Sent back for:** a comment that contradicts the `order by` under it; a saved row named after
  a dirty tree at a commit without the change; no entry in `eval/tried.ts`; `main` not merged.
  Four mutations of the order: all caught.
- **PR 10b's brief (ai-engineer, ~3 min, 21 tool calls), approved:** up to 20 matches and $4.00,
  stop after the first answered match if it costs more than $0.18 or takes more than 40 s; no
  Voyage call. The engineer expects A6's 20 seconds to fail and about $0.06 a match.
- **Found in the brief, open:** the answer step reserves $0.60 to $1.28 before it is sent and the
  app's cap is $2 a UTC day, so about 12 matches a day fit although the limit allows 30. The CTO
  decides with 10b's measured numbers (a lower `max_tokens`, a token count before reserving, or
  leave it).


## 2026-12-14: PR 11b merged, PR 10b sent back, and the switch to the software-factory plugin

**Why the switch (measured, from Rúben's usage page and the session):** in two days, Fable reached
100% of its weekly cap. The old CTO session, a single Fable main session at high effort, used
**218M context tokens**. Each of its turns re-read the whole conversation, and that conversation held
diffs, logs and test output. The engineers ran on Opus and were not the cost.

**What changed in the rules:**
- The team comes from the plugin (v0.3.0), not `.claude/agents/`, which is deleted. Three leaders run
  as main sessions on Opus: the CPO (new: users, PRDs, product acceptance, leads the designer), the
  CTO, and the CMO (new: users, positioning, launch, drafts, never publishes). Design work moves from
  the CTO to the CPO.
- Work moves by GitHub labels (`feature` → `ready-for-build` → `in-progress` → `needs-acceptance` →
  `shipped`). Product acceptance is the CPO's, in a browser. The CTO no longer opens one.
- The CTO keeps its context small: subagents do the reading, reads are narrow, state goes in
  `docs/company/state/cto.md`, and the session restarts after two merged PRs. Messages to Rúben follow a fixed
  phone-sized format.
- Leaders push back with evidence marked measured / observed / judgment. Dissent is recorded in
  `docs/company/decisions.md`.
- Unchanged: the standing authority (the CTO merges 🔴 on evidence), the money rules, the hard rules,
  the PR format and the lesson per PR. `CLAUDE.md` now holds each rule once.
- Moved: this log (from `docs/factory-log.md`) and spec §0's decisions to `docs/company/`. The log
  kept its history through `git mv`. §0 left a pointer in the spec.

**Finished under the new rules, before the switch:**
- **Design 12:** already merged as #48 on 2026-12-13, with the same head commit as the unpushed
  worktree branch. Nothing to push. The brief for this session was stale.
- **PR 11b (GitHub #63, backend-engineer): merged after one CTO review round, no rejection.** Re-run
  by the CTO:
  - 2,704 tests, typecheck, and lint with no warnings.
  - 10 mutations of the 🔴 guards, 10 caught.
  - The daily crawl `--once` on fixtures, twice, in a throwaway database: +7 jobs, then 304×3.
  - The alarm against a live local service: public `{"database":"ok"}`, the search secret → 401,
    the alarm exits 0.
  - **Found by the real run, carried to 11c:** `MAX_AGE_HOURS=0` does not force a failure in the
    first ~3 minutes after a crawl. `ageHours` rounds to 0.0 and the test is `>`. The tests and the
    engineer's evidence missed it, because no test ran the forced check against a fresh crawl.
- **PR 10b (GitHub #64, ai-engineer): sent back in round 1.**
  - CI was red: 6 of 2,688 tests failed.
  - CI sets `LLM_MODE=replay`, and six tests read the ambient env. They passed on the engineer's
    machine only because the variable was unset there. The engineer's evidence said "2,688 passed"
    and didn't mention CI.
  - The fix went to a fresh plugin ai-engineer, because the original agent belonged to the old
    session.
  - **CTO decisions:** pricing agreed; `max_tokens` stays at 8,000; no token-count call;
    experiments A and B go to the CPO.
  - **Spend in 10b's measurement run: $0.8736 real** (12 matches; the throwaway ledger said $1.38
    before the pricing fix).
- **Worktrees:** 28 removed (all merged, all clean, every head inside its merged PR's head).
  - **Kept:** PR 10b's two worktrees (one per round).
  - **Also kept:** two locked by a still-running Fable session (`02b-fixture-corpus`, merged; and a
    detached checkout at 11b's head). Neither holds unpushed commits.
- **Brief lesson:** "tests pass" now means "tests pass with CI's environment". The 10b round 1
  brief asks for both runs.

## 2026-12-14: PR 10b merged in round 2

- **PR 10b (GitHub #64): merged.** Round 2 was done by `software-factory:ai-engineer`, its first
  brief under the plugin: 31 tool calls, ~11 min, about 72k tokens.
  - The fix was in the tests only. Each test now stubs `LLM_MODE` and the key itself. Production
    code is unchanged.
  - Re-run by the CTO with CI's `LLM_MODE=replay`: 117 files, 2,747 tests. Lint shows no warnings.
  - Mutation: stubbing `replay` back in brings exactly the 6 CI failures back. CI is green.
- **Reported by the engineer, not reproduced:** one flaky local run, in `redact.test.ts`
  ("guardCv's cost on hostile input") and `src/lib/search/client.test.ts`. Both passed alone and in
  three later full runs. Watch for it.
- **Brief note:** the round 2 brief asked for both env runs and a mutation, and got them on the
  first try.
- **Spend:** $0 in round 2. The whole PR: $0.8736.

## 2026-12-15: PR 11d merged in round 1

- **PR 11d (GitHub #75, backend-engineer): merged.** Split from 11c, because 11c (the full crawl on
  the machine) waits on the deployment, which isn't done. 32 tool calls, ~9 min, about 82k tokens.
  - The fix: a limit of 0 always fails, with the reason `forced check (MAX_AGE_HOURS=0)`. Every
    other limit keeps `>`. `>=` was rejected because a negative age from clock skew would still pass.
  - The real run (throwaway DB, fixtures): the crawl reported `ageHours: 0`. Main's alarm exited 0,
    which reproduces the bug. The fix exits 1 with the forced reason. With no limit set, it exits 0.
  - Re-run by the CTO: 24/24 alarm tests. Disabling the guard fails 3 of them. CI is green.
  - Also fixed: a false line in `deploy/self-hosted/README.md`. The brief pointed to the wrong
    README.
- **Flaky:** 1 failure out of 2,749 tests, seen twice locally by the engineer, test not named. Same
  pattern as 10b's. Next brief: capture the name of any failing test.
- **Spend:** $0.

## 2026-12-15: PRs 13a and 10h merged

- **A miss by the CTO:** at the start of the session I read an empty `ready-for-build` list and
  stopped after 11d. The CPO had filed #70, #71 and #73. Rúben asked why I'd stopped. From now on,
  list every open issue, not just one label.
- **PR 13a (GitHub #77, frontend-engineer): merged in round 1.** 38 tool calls, ~47 min, about
  104k tokens.
  - `SITE_INDEXABLE` (exactly "1") opens the layout's robots. `/search` and `/match` are always
    closed.
  - The footer already had the disclaimer.
  - The launch checklist is now `docs/launch-checklist.md`.
  - Re-run by the CTO: `src/app` 182/182.
  - Mutations: removing the closed robots from `/search` fails 3 tests; opening by default fails 4.
  - The real build/start, with curl over 5 routes × 2 flag states, matched.
  - Named failure: `src/service/image.test.ts` failed while a `next` import sat in `src/lib`. It
    was the guard working, not a flake.
  - **Spend:** $0.
- **PR 10h (GitHub #78, ai-engineer): merged in round 2.**
  - The first run stalled: two background shell calls hung for 10 min. Resumed with SendMessage,
    and no work was lost.
  - **Round 1 rejected:** the engineer squashed with `git reset --soft origin/main` after main had
    moved, so the commit reverted PR 13a. Caught by `git diff --stat origin/main...branch`.
    Rebuilt with only its 15 files.
  - **Real run** on 5 synthetic CVs: cited text median 109–151 chars (was 673–927). 41/41
    reasons labelled, 40/40 sections parsed, 0 citations dropped. Mean $0.074 per match (bar
    $0.11).
  - Re-run by the CTO: the match tests 373/373. Removing the "whole" branch fails 4 tests.
  - **Spend: $0.3684** Anthropic (approved $0.60). Voyage: 0.
  - Total: 58 tool calls, about 196k tokens.
- **Brief lessons:**
  - Every brief now asks for `git diff --stat origin/main...HEAD` before pushing.
  - The 1-in-2,700 flake didn't appear in 13a or 10h. It is still unnamed.

## 2026-12-15: PR 10i merged in round 1

- **PR 10i (GitHub #80, frontend-engineer): merged.** 44 tool calls, ~7 min, about 132k tokens.
  - Reasons render as CV / Job pairs. The cited sentence is marked inside its passage.
  - When the whole passage is cited, or the sentence can't be found in it, nothing is marked.
  - Marks are checked against the passage length before use.
  - Re-run by the CTO: 438/438 in `src/lib/ui` and `src/components/match`. Removing the end-bound
    check fails 1 test.
  - Screenshots: 4, 444 KB. The diff stat showed only the PR's 11 files.
  - #71 is now `needs-acceptance`.
- **Not verified:** a real screen reader. That's the CPO's acceptance.
- **Spend:** $0.

## 2026-12-15: PR 10j merged; the deployment, day 1 (Vercel and the app database)

- **PR 10j (GitHub #82, frontend-engineer): merged in round 1.** 96 tool calls, ~15 min, about
  202k tokens.
  - `/match/example` comes from the committed fallback, a replayed synthetic match. View ad and
    Apply are hidden, because those jobs are invented.
  - The loader prefers a fresh daily file (PRD 006 option b, a later PR).
  - Re-run by the CTO: 495/495. Turning live links off by default fails a real-match test.
  - **Carried to option b:** a file read at runtime on Vercel won't see a file written after the
    build. Option b needs a store.
  - **Spend:** $0. #70 is `needs-acceptance`.
- **The deployment (with Rúben):**
  - The corpus dump is outside the repo (87 MB). Restore rehearsed into a throwaway DB: 4,190
    jobs and 33,604 embedded chunks, identical.
  - The pilot's Voyage tokens, read from `crawl_runs`: 13,126 + 888,751 + 3,797,568 = **4.70 M**
    (never logged before).
  - Neon project created by Rúben. App tables migrated by the CTO, with the address hidden in the
    output.
  - The Vercel project was created by the CTO through the MCP; Rúben approved the access.
    - Rúben told the CTO to set Vercel's secrets. Production only: `IP_HASH_SECRET` (generated,
      shown nowhere), `APP_DATABASE_URL`, `ANTHROPIC_API_KEY`. Each was piped from `.env` to the
      CLI, and no value was printed.
    - `APP_DATABASE_URL` on Vercel is Neon's **direct** address, not the pooled one. The app's
      connections send `statement_timeout` as a startup parameter, which PgBouncer can refuse.
      The limiter tests against the pooled address stay a measurement for later.
    - Node pinned to 22.x on the project. Vercel had picked 26 from `>=22.11`.
  - **Incident:** Vercel's default protection on Hobby leaves the production domain public.
    - The production address answered 200 for about 4 minutes. That build had no env vars, no
      model key and no search service, and its pages were `noindex`.
    - Fixed by setting the protection to `all`. All paths now answer 302.
    - Lesson: curl the production alias straight after any project is created.
  - **Waiting on Rúben:** the machine (restore, service), the tunnel, then `SEARCH_SERVICE_URL`
    and `SEARCH_SERVICE_SECRET`. Also the Neon and machine regions, to choose the function region
    (today `iad1`).

## 2026-12-15 (later): the machine is live; PRs 1c, 7b and 5g

- **The machine (CTO over SSH, with one sudo step by Rúben):**
  - jobs-rag runs in its own compose on the server: database, service, and a `cloudflared`
    container on the compose network.
  - Operated through a root-owned script with fixed subcommands and NOPASSWD for that path only.
    Same pattern as vagas.
  - The `.env` secrets were generated on the server and never printed.
  - Tunnel `jobs-rag` (its own, created with this Mac's `cloudflared` login). The hostname is in
    Vercel's settings only.
  - Restored 4,190 jobs and 33,604 embedded chunks. It took over 10 minutes under the 1 GB
    database cap.
  - Memory: db 448 MB, service 110 MB, tunnel 16 MB.
  - Checks: health `{"database":"ok"}`; POST without the secret → 401; hybrid search 200 in
    1.03 s cold.
  - Code reaches the server by `git archive main` over SSH, then `up`. Not automated.
- **Measured (`deploy/README.md` section 6), from the Mac in Portugal, not from Vercel:**
  - Hop: text searches median 219 ms (worst 659). Corpus reads median 124 ms (worst 154).
  - Cold limit on Neon after 10 idle minutes: first check median 1,194 ms (worst 1,274), against
    the app's 1.5 s limit. Then 167 ms.
  - Under the limit, with ~0.2 s to spare. Re-measure from `lhr1`.
- **PR 1c (#84, CTO):** `vercel.json` pins `lhr1`. Three redeploys after changing the project
  setting stayed in `iad1`. The preview and production now run in `lhr1`.
- **PR 7b (#87, frontend-engineer, round 1):** job links open a new tab (CEO's call, issue #86).
  16 tool calls, ~3 min.
- **PR 5g (#88, ai-engineer, round 2), issue #85, found by Rúben on the deployed app:**
  - The bug: "backend engineer ruby remote" returned 0 Ruby jobs.
  - Round 1: IDF-weighted text scoring. Sent back because hybrid, the deployed mode, still put
    Ruby at rank 17. The CTO ran hybrid himself: the engineer had no Voyage key, and the
    permission system correctly refused `.env`.
  - Round 2: a third RRF list of text hits that contain a query word under 1% df.
    - Named-skill series, hybrid: P@10 76.0 → 88.0%, R@20 71.9 → 89.6%.
    - The fixture text gate held: 96.5% / 96.7% / MRR 0.904.
    - Live on the server: Ruby at ranks 1, 2, 3, 4, 5, 8, 10 with the remote filter.
  - Replay re-recorded by the CTO: one Opus match, **$0.0852**.
  - **Watch:**
    - That recorded match has 4 uncited lines; 10h's run had 0.
    - The hybrid fixture gate can't run without fixture vectors.
    - "Rubie" and "ruby" collide as stems.
  - The engineer took 122 tool calls over two rounds, about 420k tokens.
- **Spend today:** Anthropic $0.3684 (10h) + $0.0852 (5g) = $0.45. Voyage: 52 tokens.
- **Brief lesson:** an engineer can't run anything that needs a key. Name in the brief who runs
  the key-bearing steps (the CTO), and seed the cache first, so the engineer can iterate keyless.

## 2026-12-15 (afternoon): PR 6b part 1 merged; the full crawl ran; the embed run started

- **PR 74 (CPO seed)** merged by the CTO, docs only. Two stale worktrees from the Dec 12 session removed.
- **PR 6b part 1 (#90, ai-engineer, 2 rounds):** the real snapshot (pilot: 179 boards, 4,190 jobs,
  33,604 chunks with vectors) frozen into schema `eval`; 31 gold queries (4 written by the CEO);
  `eval:pool` and a local labelling page; the common-word variants behind an eval-only option.
  - Review: 2,942 tests at round 1, CI green at round 2. Broke `assertSnapshotReady` → 2 tests fail;
    flipped the default text variant → 15 fail (incl. the fixture gate).
  - Round 2: the real pool was 754 judgements (~3–4 h of the CEO). Variant runs cut to top-5 → 650.
    The base runs alone are ~608 (vector alone adds 157), so it stays ~2.7–3.6 h, in two sittings.
  - The CTO seeded `eval.query_cache` with the key: **358 Voyage tokens.** Sourcing `.env` was refused
    by the permission classifier until the CEO approved it in chat.
  - 74 + 4 tool calls; ~470k tokens.
- **PR 11c started (CEO's OK, 12-15):** DB memory cap 1 → 2 GB (`.env` on the machine; the server had
  2.2 GB available). New fixed subcommands in the root-owned ops script (`tenants-sync`,
  `crawl-full`, `embed-full`, `run-logs`, `run-stop`, `embed-dry`, `runs`, `size`), installed by the
  CEO with sudo. The first attempt ran on his Mac (macOS has no `root` group, nothing changed):
  briefs for the CEO must say "on the server", with logging in to it as step one.
  - tenants:sync: 3,568 boards (+6). Crawl run 7, text-only: 3,395 ok, 132 × 304, 41 × 404;
    **jobs +53,467 (57,536 total), 486,137 chunks, 453,822 pending; 2,627 s; DB 1.3 GB.**
    The crawler container peaked at ~213 MB of 768 MB.
  - Embed dry run: 410,923 distinct inputs, 286.6 M characters, ~57–96 M tokens (measured
    4.5 chars/token in the first batches → ~64 M), ~119 h at 10k TPM.
  - `embed-full` started 12-15 ~13:00 UTC, `--max-tokens 90,000,000`. Running Voyage total before it:
    4,699,445 (crawl_runs) + 358 + earlier query tokens.
- **Issue #91 (CV PDF upload, read in the browser):** CEO approved the CTO's proposal; CPO amended
  PRD 002 (#92), designer drew §11 (#93); both merged. PR 10k briefed to the frontend engineer.
- **Spend:** $0 Anthropic; Voyage 358 tokens + the embed run (logged when it ends).

## 2026-12-15 (evening): PR 10k merged in round 2

- **PR 10k (#95, frontend-engineer), issue #91:** CV upload (PDF) read in the browser with PDF.js
  (`pdfjs-dist` 6.5.438, legacy build: the modern one failed in Chromium 131), lazy on the first
  pick, worker from our origin. Every handoff §11 state.
  - Round 1: 2,985 tests; a real Chromium run on `next start`, 45/45 checks (six synthetic PDFs, an
    over-10 MB file, offline retry, no request with a body or to another origin).
    `/match` initial JS +8.5 KB raw / +3 KB gzip (the form's own words); PDF.js on the first pick
    1.78 MB raw / 551 KB gzip.
  - Round 2 (CTO): `isEvalSupported: false` and a test that the shipped PDF.js has no `new Function(`.
  - CTO break test: emptied the `%PDF-` check → 4 tests fail.
  - Accepted: PRD wording over the handoff for locked / no-text / blank items.
  - Not verified: Firefox, Safari, phone pickers, a screen reader (CPO acceptance on two phones).
  - 88 tool calls, ~210k tokens, ~23 min + ~2 min.
- **Spend:** $0.

## 2026-12-15 (afternoon): 11c embed run cut by a power loss, restarted

- **Run 8** (`embed-full`) stopped after 13 batches, **101,300 Voyage tokens**: the server lost power
  at ~13:14 UTC (the CEO unplugged it while cleaning; not a fault). It booted at 14:20; the run row
  stayed `running` until the restart marked it `failed`. Nothing lost: the backfill resumes by hash.
- **Run 9** started 14:44 UTC, same command; ~8,000 tokens/min measured over 4 batches (the
  no-card ceiling). ETA ~2026-12-21.
- Found by the CTO only because the CEO asked: nothing alarms on a stalled embed run. The token
  counter in `runs` not moving for >10 min is the signal.
- CEO asked whether it can go faster for free: no. The no-card limit is the bottleneck; a payment
  method was not recommended, as 12-21 is two weeks before the 01-04 start-by date.

## 2026-12-16: 11c embed run re-paced after the Voyage card

- Rúben's Voyage dashboard shows Usage tier 1 (he had added a card): 2,000 RPM / 8M TPM for
  `voyage-4`; free tokens still apply (Voyage docs). Decision 7 updated (#98). Dashboard total
  12-16: 14,579,636 tokens used, which agrees with `crawl_runs` plus unrecorded query embeddings.
- Run 9 stopped at 10:36 UTC: **9,176,073 tokens** over ~20 h at ~7,750/min. Rúben changed the
  server ops script's `embed-full` to `--rpm 300 --tpm 1000000` (sudo; the CTO has none outside it).
- Run 10 from 10:37 UTC: 128-input batches of ~17k tokens, **~59,800 tokens/min measured** over
  5 min (~17 s a batch, sequential: the server's write, not Voyage, is now the limit). 344,992
  hashes left; ETA ~2026-12-17 02:00 UTC.

## 2026-12-17: 11c embed run finished

- **Run 10 ok**, 2026-12-16 10:37 → 2026-12-17 13:31 UTC (97,260 s, ~27 h; the 15 h ETA from the
  first 5 minutes was wrong: the pace fell as the table filled, cause not measured). 344,992 inputs
  into 380,579 chunks, 2,696 requests, **48,529,338 Voyage tokens**; term_stats 171,110 terms.
- Corpus: 57,536 jobs, **486,137 chunks, all with vectors**. DB on disk 2,502 MB.
- Voyage running total in `crawl_runs`: **62,506,156** (+ unrecorded query embeddings), of the
  150M stop and 200M free. Spend $0.
- Not yet done: the daily crawler (the corpus is as of 12-15), the full-size latency measurements.

## 2026-12-17/18: search down at full size; slim eval round; memory and prewarm

- **Merged:** #101 (CPO, slim gold set), #102 (12d, /eval question count, frontend, 1 round),
  #104 (6c, `eval:pool --slim`: **71 cards**, grades carry over, ai, 1 round), #106 (1d, pg_prewarm
  on boot + autoprewarm, backend, 1 round), #107 (5h, text side capped at 2,000 candidates in
  GIN-only tiers, ai, 1 round; reported loss: broad queries keep 1–4% of the old 200 chunks).
- **Incident: every search on the deployed app failed (503 at the 4 s deadline) once the corpus
  reached 487k chunks.** Found 12-17 23:47 by the CTO when the CEO asked to query. Measured through
  a read-only `diag` subcommand of the ops script (installed by the CEO; runs `deploy/self-hosted/diag.sql` on the
  server, not in git): spinning-disk RAID1, ~10 ms a random read; hot set = HNSW 577 MB + GIN 131 MB +
  heap 825 MB + TOAST 676 MB vs 512 MB shared_buffers. Vector search 8–9 s cold; old text side 92.7 s.
- **Fixes so far:** DB memory 2 → 2.5 → **3 GB, shared_buffers 2 GB** (CEO OK, `.env` on the server);
  prewarm (#106): 709 MB in 145–183 s at boot; heap loaded with `pg_prewarm(buffer)` by hand.
  Measured warm: vector search ~18 ms, text ranked read ~90 ms. **Still: 3 of 4 app searches hit the
  deadline** (one 2,385 ms). PR 5i (stage-timing log line) briefed to find the slow stage; suspect
  the details stage reading TOAST.
- Server memory after: ~0.9 GB available (another app ~0.5 GB also there). Watch it.
- The by-hand crawl (run 11, 12-17 23:35) was stopped during the diagnosis; corpus still as of 12-15.
- Lesson for briefs: PRs 5–5g were tuned on a 33k-chunk pilot on a laptop SSD; nothing measured
  the 15× corpus on the target disks before it went live. Full-size measurements belong before the
  embed run finishes, not after.

## 2026-12-18: search fix series merged and deployed

- **Merged (all #68):** #109 5i stage timings, #110 1e prewarm hot set, #112 5j late text fetch,
  #113 1g 256-dim vectors (Matryoshka cut of Voyage 512, halfvec inline), #114 1g fix (golden
  fingerprint ignored id order inside RRF ties; flaky 2 of 5 before, 5 of 5 after).
- Server after migration 0004: HNSW 577 -> 352 MB, TOAST 676 -> 289 MB, embeddings inline.
- Not yet measured: live search latency and the quality cost of the 256 cut (needs #72 labels).
- Log gap: review rounds for these five PRs were not recorded before a context clear; see each PR.

## 2026-12-18 evening: build run, nothing buildable

- No open PRs; every in-progress issue (#67, #68, #69, #72) and bug #103 waited on the CEO, with no
  wait issue recorded, so `factory-run` counted them as buildable. Opened **#116** (measure the
  search fix: share-link OK or the CEO runs 4 searches), **#117** (71 labels), **#118** (daily
  crawler + alarm secrets) and linked them as GitHub blockers. Spend $0; no engineers started.
- Service log since the 12-18 deploy: health and corpus requests only, no search, so the fix is
  still unmeasured. Not used: the Vercel connector's fetch, because it creates a share link.
- State file corrected: the chunk heap has been in the boot prewarm since #110.
- Brief/process lesson: open the wait issue in the same cycle that hands a step to the CEO.

## 2026-12-18 late: build run, first live search measured

- **Merged #105** (CPO research note on job-search MCP servers; docs only, 🟢, CI green).
- **First real search on the deployed app since the fix: 200 in 1,210 ms** (embed 1,002 · terms 89
  · count 94 · candidates 149 · text 133 · vector 35 · fuse 2 · details 22). Database stages ~0.2 s,
  down from 8–90 s. 1 of the 4 searches the #116 bar needs; asked for 3 more on #116, any source.
- Still blocked on the CEO: #116 (3 searches) -> #68, #69, #103; #117 labels -> #72; #118 -> #67.
- No engineers started; spend $0.

## 2026-12-18 night: build run, PR 5k and PR 10l merged

- **Directive #123** (CEO: work on #121 now) applied and closed. Merged two CPO docs PRs, #125
  (competitor CV-matching research) and #126 (CPO state). Both 🟢 with CI green.
- **PR 5k (#129, ai-engineer, issue #121): merged after 2 rounds.** About 100 tool calls and ~55 min.
  It resumed from the WIP branch the killed 19:02 run left.
  - Cause: a generic plan. postgres.js prepares every statement, and after 5 runs a connection
    may keep a plan made without the values. For a CV query's huge "any word" tier, that plan read
    the whole tier (86,710 heap pages, 6.3 s on the stand-in).
  - Fix: one line, `plan_cache_mode = force_custom_plan`.
  - Worst CV query, estimated for the server: 6,346 → ~385 ms. Top-200 results identical on 15/15 CV
    and 50/50 plain queries. Fixture eval unchanged.
  - CTO break-it: removing the line fails the new test.
  - Round 2: CI red. The newly saved eval row became "the run before" on `/eval` and broke 2 page
    tests. The row was dropped, because its numbers were identical.
  - Found along the way: the local stand-in had copied the pre-0003 row layout, so the WIP bench
    blamed TOAST wrongly. Fixed in `scale-standin`.
  - Opened **#130**: country/region filters read TOAST row by row, estimated 13–90 s, unmeasured.
  - Deployed to the server (migrate 0005 + restart, prewarm 15.8 s). Not measured on the server yet:
    **#131** asks the CEO for 6 searches, or a `bench` subcommand (CTO recommends the subcommand).
- **PR 10l (#128, backend-engineer, issue #70): merged after 2 rounds.** 92 + 11 tool calls, ~18 min.
  - What it does: a Vercel Cron route runs the synthetic backend CV through the real match and
    stores it in `match_examples`, and `/match/example` reads the newest row.
  - Guards: auth hashed and constant-time, 503 when the secret is unset. The ledger and the $2 day
    still apply. One run a UTC day (advisory lock plus a unique day).
  - Round 1 sent back four items:
    - The PRD's "≥3 cited jobs" wasn't enforced.
    - `/match` could wait ~5 s on a down app DB; now capped at 300 ms.
    - No retry; a second cron now runs at 11:15.
    - Number 10k was already taken (PR #95), so this became 10l.
  - The spec reviewer subagent found items 1–3, and the standards reviewer found item 4.
  - CTO break-it: an auth that always passes fails 9 tests; MIN_CITED 3 → 2 fails 1.
  - Real run (engineer, fixture corpus, live Anthropic): 201 in 18.4 s for **$0.0847**; a second
    call spent nothing; 20 page loads wrote 0 rows.
  - Migration 0005 applied to the app DB by the CTO (table present, 0 rows).
  - Waits on **#127** (CRON_SECRET in Vercel) before it runs in production. #70 stays in-progress,
    blocked by #127.
- **Spend:** Anthropic $0.0847, Voyage 0 tokens.
- **Brief lessons:**
  - A PR number must be checked against `docs/lessons/` before it's briefed; 10k collided.
  - Tell an engineer who saves an eval row that `/eval`'s page tests pin the last two rows.
  - GitHub's git endpoint returned 503 for ~4 min after a merge. The API kept working; retry, don't
    debug.

## 2026-12-18 (late build run): PR 10m

- **Frontier:** only #124 was open. Every launch item (#121, #130, #70, #72, #67) waits on a CEO decision (#131, #127, #117, #118), and none of those had an answer.
- **PR 10m (#133, ai-engineer, issue #124): merged in 1 round.** 59 tool calls, ~9 min.
  - Cause: the prompt asked for "1 or 2" gap lines on every fitting job, so the model had to write one even when the CV covered everything. Before the change, all 8 fitting jobs had a gap and one of them was padding.
  - Fix: 0 to 2 gaps. A requirement the CV shows is never a gap. No gaps means no "Gaps:" line. The parser, schema and UI already handled empty gaps; tests now pin that.
  - Replay fixture re-recorded (48.9 → 25.5 KB). Fallback example regenerated deterministically; its heading moves from 6 to 5 of 8 jobs fit.
  - Real run on 3 synthetic CVs, before and after: gap lines 15 → 11, fitting jobs with no gaps 0 → 1, met-gaps 0 → 0. The original case didn't reproduce on the fixture corpus, so the CPO's acceptance on the deployed app is the real re-check.
  - Review: the standards reviewer flagged a real-ad fragment quoted in the lesson and the PR body; the CTO paraphrased both. The spec reviewer found nothing missing; the fix is proven on format, not on rate.
  - CTO break-it: restoring the old "1 or 2" wording fails 4 tests, including the byte-exact replay.
  - To watch, one sample: the gameplay CV's no-fit lines were uncited 6/6 after the change, against 2/5 before.
- **Spend:** Anthropic $0.4665 (6 Opus matches; the cap was $1.50). Voyage 0 tokens.
- **Docker:** started by the engineer, quit by the CTO at the end.
- **Brief lesson:** the brief guessed that the parser and UI needed changes; they didn't. A minute's grep before briefing would have trimmed the brief to the prompt plus tests.

## 2026-12-18 (night build run): CEO answers applied, PR 5l

- **CEO answers:** #127 yes, #131 B. Both applied and closed.
- **#127 / #70 daily example, by the CTO:** `CRON_SECRET` generated and piped to Vercel production (never printed), production redeployed, one run triggered with `vercel crons run`.
  - Result: `matched`, 8 jobs of 57,638 searched, real Ashby links (3 checked, all 200).
  - Cost **$0.1001** (Haiku $0.0003 + Opus $0.0997), above the $0.08 estimate: ~$3/month of the $40 cap.
  - `/match/example` revalidates hourly, so it still showed the fallback right after the run. #70 → `needs-acceptance`.
- **PR 5l (#138, ai-engineer, issues #121 #130): merged in 1 round.** 67 tool calls, ~17 min.
  - What: `pnpm search:bench --live` times the service's own search (27 synthetic searches: plain, CV-style, country/region) on a read-only connection, with stage timings and the EXPLAIN of the slowest filtered query. The service's pool settings moved into `connectLikeService`, shared by both.
  - Engineer's evidence: 3090/3090 tests on a throwaway Homebrew Postgres; no Voyage run (no key in its environment, and it rightly didn't load `.env`).
  - CTO review: the service refactor is option-for-option identical. Break-it: removing the read-only parameter fails the write test. CTO real run with Voyage on the fixture corpus: plain p50 235 ms, CV p50 331, geo p50 225, **670 Voyage tokens**, no host in the output.
  - Deployed to the server (prewarm 11 s). The run inside the server container waits on **#143** (CEO pastes the `bench)` line), now the blocker of #121 and #130.
- **#135 (home page "updated 15 Dec"):** diagnosed. It's not a code bug: the date is the last crawl's finish (run 7). Nothing has crawled since, because the crawler waits on #118. Linked as blocked by #118. Crawl run 11's row still says `running`.
- **PR #136 (CPO, PRD 001 amendment, docs):** merged.
- **Spend:** Anthropic $0.1001. Voyage 670 tokens.
- **What went wrong:**
  - Docker Desktop on the Mac is stuck (it says stopped, and `docker ps` hangs). The engineer and the CTO each used a throwaway Homebrew Postgres on port 55432. Without a database on that port, `pnpm test` reports 39 failing files on ECONNREFUSED and can hang.
  - The CTO's first ops call failed: zsh won't run a command stored in a variable. Use a function.
- **Brief lessons:**
  - The brief told the engineer to make a real Voyage run but didn't say where the key comes from. It should say "the CTO runs the live part", or grant `.env` explicitly.
  - The ops-script line was fixed in the brief, so the CEO's paste step could be written before the merge.

## 2026-12-18 (late-night build run): PRs 10n, 7c, 5m

- **Frontier:** no CEO answers (#143, #118, #117 still open). Buildable: #68 (failed CPO acceptance, item 3), #139 (home page, design merged this cycle), bugs #140 and #141. #141 waits a cycle: it's frontend too, and the frontend engineer took #139.
- **Merged without code review:** PR #137 (Design 14, 🟢, ~460 KB of screenshots) and PR #142 (the CPO's state file).
- **Shared database:** Docker is still stuck. The CTO started one throwaway Homebrew Postgres 17 on port 55432, loaded the fixture corpus, and all three engineers shared it. Test databases get random names, so there were no collisions. The CTO stopped and deleted it at the end.
- **PR 10n (#145, backend-engineer, #140): merged in 1 round.** 38 tool calls, ~7 min.
  - Cause: PDF.js already applies NFKC. The ligature glyph comes from a second, subset font, so PDF.js starts a new item, and the joiner put a space between every pair of items.
  - Fix: a geometric join. Items on the same baseline with a gap under 0.05 × font height get no space.
  - Fixture: synthetic, built in memory, 2,969 bytes, nothing committed.
  - CTO break-it: `touches` always false fails 3 tests.
  - Not verified: PDFs from Word, Pages, Docs or LaTeX.
- **PR 7c (#146, frontend-engineer, #139): merged in 2 rounds.** 92 tool calls, ~16 min.
  - Round 1 rejected for two reasons:
    1. The `jobsAreReal` honesty guard had no test. Removing it kept 30/30 green.
    2. A cold-start read that timed out cached the fallback for 1 h.
  - Round 2: break-it on the guard fails 2 tests; a fallback is now cached for 5 min.
  - Left for the CPO: the 360 px fold misses by 12 px; the passage is cut to ~320 chars (a departure from handoff §5.2); the paused line has no time.
- **PR 5m (#147, ai-engineer, #68 item 3): merged in 1 round.** 90 tool calls, ~31 min.
  - New optional `closeness` field on the search result (the service↔app contract, tested in both directions).
  - Rule: flagged when no query word is in the corpus and the best similarity is under 0.35.
  - Calibration on the fixture corpus: junk 0.24–0.31, typos ≥ 0.42, real queries ≥ 0.58.
  - CTO break-it: removing the text guard fails 3 tests; threshold → 1 fails 1.
  - Deployed the service to the server, then the app. **Real run on the deployed app:** the nonsense query shows the notice; "bakend enginer berlin" and the CPO's Germany query don't.
  - Known miss: junk made of real words.
- **Spend:** Voyage ~187,000 tokens (fixture corpus embed 186,848 + ~200 query tokens); running total ~62.7M. Anthropic ~$0.001 (3 Haiku query parses in the CTO's deployed check).
- **What went wrong:**
  - A first CTO break-it run silently ran no tests: zsh doesn't word-split `$F` holding several paths, so the grep showed nothing. Use a function or literal paths.
  - The deployed search page is ~300 KB per fetch: grep the saved file, never read it.
- **Brief lessons:**
  - Naming the shared database in every brief ("running, don't start or stop it, don't run `dev:setup`") let 3 engineers share one Postgres with no collisions. Keep that line.
  - The 7c brief didn't ask for a test of the real/invented guard. On a proof card, name honesty guards explicitly in the brief.

## 2026-12-19 (early build run): PRs 5n, 7d

- **Frontier:** no CEO answers (#143, #118, #117 still open). Buildable: #139 (CPO acceptance failed on 7c), #68 item 2, bug #141. #141 waits again: it's frontend, and the frontend engineer took #139.
- **Merged without code review:** PR #149 (CMO docs, 🟢: decision row, changelog, growth, CMO state).
- **PR 5n (#151, ai-engineer, #68 item 2): merged in 1 round.** 52 tool calls, ~7 min.
  - Diagnosis on the real data: one deployed search and 3 Ashby requests. No filter was wrong.
    - The "Poland" Attio job has Germany as an Ashby secondary location, so it carries the DE tag.
    - The function filter is hard SQL, and the "AI Trainer" titles really are engineering. They rank high because "backend" isn't a filter.
  - Fix, display only:
    - The card adds "· also Germany" when its text doesn't show why it passed. It uses the same `expandLocationFilter`/`passesLocation` as the filter.
    - The note says "read from the title" when the title decided the function.
  - CTO break-it: removing the matched-country filter fails 4 tests; removing the "text already explains it" return fails 1.
  - The CTO swapped one real ad title in a test for a synthetic one.
  - Deployed check on main: "Poland · also Germany", "United States · also EU" and "Remote · also Worldwide" all render.
  - Two product questions went to the CPO on #68.
- **PR 7d (#152, frontend-engineer, #139): merged in 1 round.** 100 tool calls, ~11 min.
  - Pick: strong, else possible. The label comes from the picked verdict.
  - CV and Job lines clamped to 2. Bullets stripped, and the mark offsets shift with them.
  - The CV-not-stored link has a 44 px hit area.
  - "Match my CV" ends at 685 px at 360×740 (it was 752).
  - CTO break-it, each caught: order flipped (9 fail), label hard-coded (1), verdict check removed (8), offset shift removed (3).
  - The CPO's "bordered source button" turned out to be the mock's own `.src-btn` (no border). The overflow came from the CV and Job lines.
- **Reviews:** `code-review` Standards and Spec subagents on sonnet, ~50–60k tokens each, under 35 s. They found no hard violations. Useful catches: the real title in a test (5n), and the clamp breaking "Job line matches the sentence exactly" (7d, flagged to the CPO).
- **Spend:**
  - Anthropic: ~$0.002 (two deployed searches).
  - Voyage: ≤ ~134k tokens (a fixture-corpus embed stopped at 126,292, plus at most one in-flight batch). Running total ~62.8M.
- **What went wrong:**
  - The CTO loaded the fixture corpus out of habit, and neither engineer needed it. That was ~126k Voyage tokens and ~15 min of the Mac's time, wasted.
  - `pnpm embed` failed first without `VOYAGE_TOKEN_CEILING`.
  - Flaky DB-backed tests on the shared Postgres (`prewarm`, a `search` case, `eval/snapshot`). Each passes alone.
- **Brief lessons:**
  - "Diagnose first; if the cause is a product question, don't decide it" worked. The engineer fixed the display, not a filter that was correct.
  - Tell the engineer which data sources stand in for the production DB (deployed fetch, Ashby API).
  - Only load the fixture corpus when a brief asks for a local search run.

## 2026-12-19 (build run): PR 7e

- **Frontier:** no CEO answers (#143, #118, #117 still open); #68 still waits on the CPO. The only item buildable was bug #141.
- **PR 7e (#154, frontend-engineer, #141): merged in 1 round.** 39 tool calls, ~6.5 min, ~92k subagent tokens.
  - A new `--c-mark` token so the "How this search ran" panel keeps `--c-tint`. Dark fill #3D4F8F: 2.40:1 on the page, ink 6.61:1, underline 3.84:1. That is below the 3:1 aim, because a brighter fill drops the underline under 3:1. Light mode unchanged (byte-identical screenshots).
  - The home proof card shares `.cited mark`, so it is fixed too.
  - Guard: `src/app/tokens.test.ts` parses tokens.css. CTO break-it: restoring the old #181D30 fails 1 test.
  - Reviews: Standards and Spec on sonnet, ~50k tokens each, ~20 s. No hard violations. The Spec reviewer recomputed every ratio independently. Nits: an extra "Merge Danger" PR section, and the lesson has no PR line and no Command column.
- **Spend:** Anthropic $0, Voyage 0 tokens (running total ~62.8M). No database, no Docker.
- **What went wrong:** nothing. The plan has no 7d row (7c/7d weren't added), so 7e went after row 7.
- **Brief lessons:** saying "no database needed, don't start Docker" kept the run local and fast. DB-backed tests fail with ECONNREFUSED in that case, so name the test subset that counts in the brief.

## 2026-12-19 (build run): idle cycle

- **Frontier:** empty. No `ceo-directive` issues. No answers on #143, #118 or #117. The CPO hasn't answered #68's two questions yet.
- **Fix:** `factory-run --dry-run` counted #68 as buildable (1 issue), so runs kept starting with nothing to do. I opened wait issue #156 ("CPO answers #68") and linked it as #68's blocker. Dry-run now shows 0.
- **Spend:** Anthropic $0, Voyage 0 tokens (running total ~62.8M). No engineers, no database.
- **What went wrong:** the last cycle left #68 `in-progress` with no blocker while it waited on the CPO. Any wait on the CPO needs a wait issue too, not only waits on the CEO.

## 2026-12-19 (build run): PR 11e, PR 5o, server bench

- **Frontier:**
  - The CEO answered #143 (bench line) and #158 (swappiness=1).
  - Open: PR 160 (11e, #159) and bug #161 (bench fails inside the image).
  - Closed #143 and #158. I checked #158 on the server: swappiness 1, shmem 1.87 GB resident, diag queries 9–146 ms.
  - Relinked #121 and #130 to be blocked by #161.
- **PR 11e (#160, #159): merged in 1 round.** It was opened by an earlier session; I reviewed it here.
  - 156 tests passed against a real local Postgres.
  - CTO break-it, each caught: probe before the secret check (2 fail), limit loosened to 10x (3 fail), a good second ask ignored (1 fail).
  - Spec reviewer: "twice in a row" means two asks 35 s apart in one run, not two runs 2 h apart. Accepted.
  - The probe always uses one stored chunk. Follow-up.
  - After merge I disabled the `search-alarm` workflow until #118's secrets exist. Without them it would e-mail 12 failures a day, as crawl-alarm already does twice a day. Its first real call waits on #118: I can't reach the health secret.
- **PR 5o (#164, backend-engineer, #161): merged in 1 round.** 50 tool calls, ~14.5 min, ~100k subagent tokens.
  - A dynamic import of test-support in the stand-in path only, plus `--help`.
  - A guard test walks the static imports against the dockerignore rules and `dependencies`. CTO break-it: restoring the static import fails it.
  - Known limits: static imports only, and the guard ignores the order of dockerignore rules.
  - **Real run:** I deployed main to the server and ran the ops script's `bench`. Exit 0, 54 searches.
- **Measurements (self-hosted server, 57,638 jobs / 486,137 chunks):**

  | Searches | n | Total p50 | Total p95 | Text p95 |
  |---|---|---|---|---|
  | CV | 15 | 892 ms | 1,573 ms | 1,361 ms |
  | plain | 6 | 327 ms | 688 ms | — |
  | geo | 6 | 390 ms | 812 ms | — |

  - Closed #121: the text side was 2.0 s.
  - Closed #130: the estimate was 13–90 s. The geo count stage measured 56–101 ms.
- **Reviews:** Standards and Spec on sonnet, 55–67k tokens each, 16–36 s. No hard violations on either PR.
- **Spend:** Anthropic $0. Voyage 670 tokens (bench), running total ~62.8M.
- **What went wrong:**
  - `gh pr merge --delete-branch` failed from my detached review worktree. The merge itself went through; I deleted the branch by push.
  - The server `ssh` user has no docker, so the new probe can't be called by hand.
  - The engineer's worktree had stale node_modules (`pdfjs-dist` missing).
- **Brief lessons:**
  - "Don't start Docker; rebuild the image's file set in a temp dir" gave usable evidence fast. The server bench is the run that settles it.
  - Name the plan row to follow: the plan's 5-series table stops at 5b.

## 2026-12-19 (build run): PR 5p, container swappiness

- **Frontier:** no directives; #118 and #117 unanswered; #156 (CPO on #68) unanswered. Buildable: bug #162 only. #163 is CPO-low, post-launch, so it was skipped.
- **PR 5p (#168, backend-engineer, #162): merged in 1 round.** 23 tool calls, ~6 min, ~69k subagent tokens.
  - `mem_swappiness: 1` on `db` and `service` in the self-hosted compose; a text-shape test (no YAML parser in deps).
  - CTO break-it, each caught: removing db's key (1 fail), service set to 60 (1 fail).
  - Engineer ran `docker compose config` (CLI only): key present on both services.
  - Full suite 3190 passed, 1 failed: `prewarm.test.ts` timeout, passes alone (known flaky).
  - **Real run:** deployed main 65d37fc to the server, `down` + `up`. db memcg (postgres pid) and service memcg (tsx) read `memory.swappiness` = 1; the other containers on the box read 60. Host Shmem 2.05 GB right after recreate.
- **Review:** no reviewer subagents. The diff was 4 lines of config plus a test, so I read it all myself.
- **Spend:** Anthropic $0. Voyage 0 tokens (running total ~62.8M).
- **What went wrong:**
  - The ops script's `ps` fails with a Go template parse error. I used `stats`, and mapped cgroups to containers through `/proc`.
  - The engineer found Docker Desktop running since 2026-12-18 (not started this cycle) and left it running. Not quit here because the shared local Postgres stand-in may still be in use.
  - `memswap_limit` = `mem_limit` should already forbid swap, yet the db swapped. Unverified guess: the server kernel lacks swap accounting. Watch Shmem.
- **Brief lessons:** "don't start Docker; `docker compose config` needs no daemon" worked. Naming the exact lines and the out-of-scope services kept it to 23 calls.

## 2026-12-19 (build run, late): PRD 008 merged, PR 7f merged, PR 5q held

- **Frontier:** no directives. #118 closed by the CEO (crawler + alarm secrets on), #117 unanswered, #156 (CPO on #68) unanswered. New: #166 (PRD 008, CEO-approved). Merged the CPO's docs PR #167 (PRD 008), docs only.
- **Plan:** #166 split into two parallel slices: 5q (ai-engineer, ranking) and 7f (frontend-engineer, UI only, no service change).
- **PR 7f (#170, frontend-engineer): merged in 1 round.** 80 tool calls, ~13 min, ~152k subagent tokens.
  - Most relevant | Newest as two links with `aria-current` (works without JS), `sort=newest` in the address, `orderCards` reorders the same cards (undated last), `postedLabel` (90-day rule), "Open jobs, checked <date>" from the cached corpus read.
  - Reviews: Standards and Spec on sonnet, ~60k tokens each, 23–38 s. No hard violation, no spec blocker; product calls left for the CPO (sort carries to a new query, "Posted 12 Dec" prefix, crawl time in the header).
  - CTO break-it, each caught: Newest comparison flipped (3 fail), undated first (2 fail), 90-day rule as `>=` (2 fail).
  - **Real run (deployed app, haiku agent):** 'product designer' shows 20 cards under both sorts, the same 20 jobs; Newest runs from "Posted 10 Dec" to "over a year ago"; header "Open jobs, checked 15 Dec, 12:48 UTC".
- **PR 5q (#171, ai-engineer): code accepted, merge held.** 119 tool calls, ~19 min, ~190k subagent tokens.
  - Stale (every copy >180 days) cards rank at fused score × 0.9 before the top-20 cut. CTO break-it: factor 1 (3 fail), a missing date counted as stale (1 fail).
  - Fixture eval: recall@5 51→50/57, MRR 0.904→0.844, recall@10 96.5→98.2%. Every answer that moved down is a gold answer >180 days old. The PRD criterion "top-5 does not drop" fails as written, so the CPO decides (wait issue #172, blocks #166). Not re-tuned to 0.95 (that would fit 30 questions).
  - Baseline for the post-deploy count (deployed app): 'product designer' top 10 has 2 ads >180 days (+1 at 6 months); 'senior Go backend engineer, remote' 1 (+1).
- **Crawler:** run 12 aborted 22:50 (db restarted under it, 76k Voyage tokens); run 13 started 23:05, ~177/3568 boards at 23:17, 105k tokens so far.
- **Spend:** Anthropic $0. Voyage: 0 from this cycle's PRs; crawler runs 12–13 ~181k so far (running total ~62.9M).
- **What went wrong:**
  - Docker Desktop is hung: `docker ps` never returned (stopped after 120 s). Engineers were told not to use it; both worked on the Homebrew stand-in.
  - The local `jobsrag` database has no `jobs` table, so neither engineer could measure on a real-sized corpus; the server count waits for the merge.
  - 5q's engineer merged main into the branch rather than rebasing, so the saved eval row names a commit that won't be on main after squash.
- **Brief lessons:**
  - The PRD's eval criterion and its intent conflicted (a gold set that ignores age, against a rule that demotes by age). I should have seen that at planning and asked the CPO for a criterion on fresh answers only, before the work.
  - "UI only, no change to src/lib/rag/" made the two PRs truly parallel: no conflicts.

## 2026-12-19 (build run, 23:30): idle cycle, wait issues

- **Frontier:** no directives; no answers on #117 (CEO), #172 and #156 (CPO). Open PR #171 is held for #172. #67 and #135 wait on crawl run 13 (running, 120k Voyage tokens at 23:19, pass ends ≈03:00 UTC). #163 is CPO-low, post-launch.
- **Action:** opened wait issues #174 (crawl run 13; blocks #67, #135) and #175 (launch or a real CV; blocks #163), so factory-run stops counting them as buildable. `factory-run --dry-run` now: 1 open PR, 0 issues.
- **Merged:** 0. **Engineers:** none briefed. **Spend:** Anthropic $0; Voyage only the crawler (running total ~62.9M).
- **What went wrong:** previous cycles left blocked work unlinked to a wait issue, so the runner kept seeing work that wasn't buildable. The held PR still counts as work; that is a factory gap, not fixable here.

## 2026-12-19 (build run, 23:22): idle cycle

- **Frontier:** unchanged. No directives; no answers on #117 (CEO), #172 and #156 (CPO). #171 held for #172. Crawl run 13 running (144k Voyage tokens at 23:22), so #174 stays open.
- **Merged:** 0 code PRs. **Engineers:** none. **Spend:** Anthropic $0; Voyage only the crawler (running total ~62.9M).
- **What went wrong:** this cycle started 10 minutes after the last idle one only because held PR #171 counts as work (factory gap already noted).

## 2026-12-19 (build run, 23:24): idle cycle

- **Frontier:** unchanged: no directives, no answers on #117, #172, #156. #171 held for #172. Crawl run 13 running (153k Voyage tokens at 23:23), #174 stays open.
- **Merged:** 0. **Engineers:** none. **Spend:** $0; Voyage only the crawler (~62.9M total).

## 2026-12-20 (build run, 00:20–01:00): PR 5r and PR 7g merged

- **Frontier:** no directives; no answers on #117, #172, #156. New bugs from the CPO's #69 walk: #179 (high: match fails "search is unavailable" while home search works) and #180 (low: Match button enabled on an empty form). Crawl run 13 still running, #174 stays open. Merged the CPO's state PR #181 (docs only).
- **PR 7g (#182, frontend-engineer): merged in 1 round.** 39 tool calls, ~5 min, ~93k subagent tokens. Real `disabled` on an empty/whitespace box, muted reason line via `aria-describedby`; a refusal wins. Reviews (sonnet, ~50k tokens each): no blocker. CTO break-it: `disabled={false}` → 4 fail. Screenshot checked (360 light).
- **PR 5r (#183, ai-engineer): merged after 1 rejection.** ~102 tool calls, ~19 min, ~187k subagent tokens.
  - Cause from Vercel logs: all three CV searches hit the client's 5 s timeout while the server service, busy with the crawl, cut uncached searches at its 4 s deadline; home search used the embedding cache.
  - Fix: one retry per unavailable search, fuse what answered and say so, give the address slot back when the service couldn't serve the match (global slot, ledger and caps keep it). maxDuration 85→90 (match), 95→100 (cron).
  - Round 1 rejected: break-it removing `window_start` or `count > 0` from the give-back UPDATE failed no test (🔴 counter code). Engineer added two real-DB tests; each now fails its break-it. Other break-its (refund on the wrong reason, no retry) caught at once.
  - **Not verified:** a real match on the deployed app (POST behind SSO; no keys locally). The CPO's walk is the real run; CTO reads the Vercel logs after.
- **Filed:** #184 (service embed runs past its 2 s Voyage timeout under crawl load; server logs keep 100 lines, no timestamps).
- **Spend:** Anthropic $0; Voyage 0 from PRs (crawler run 13 at 864k tokens; total ~63.6M).
- **What went wrong:**
  - My first break-it loop ran zero tests: zsh doesn't word-split `$T`. Caught because the counts said 0 of 0.
  - My first 7g review comment said the screenshots matched before I had opened one; I then checked (it did). Look first, write second.
- **Brief lessons:** the 5r brief said "real run if reachable"; it wasn't (SSO, no keys), so the bar for a network fix on this app is a post-merge log read. Say that in the brief up front next time. Telling the two engineers which file the other owned kept them conflict-free.

## 2026-12-20 (build run, 00:53–01:20): PR 5s merged (#184)

- **Frontier:** no directives; no answers on #117, #172, #156. Crawl run 13 still running, #174 stays open. Only buildable item: bug #184 (unprioritised by the CPO, but nothing else was on the frontier, so it displaced nothing; said so on the issue).
- **PR 5s (#186, backend-engineer): merged in 1 round.** 62 tool calls, ~23 min, ~148k subagent tokens.
  - Cause (reproduced locally, not proven on the server): only the Voyage fetch had a timeout; the query-cache read/write in Postgres had none. A locked `query_cache` held main's embed step to the 4 s deadline (503, `embed 4003+`), the same line the server logged.
  - Fix: one 2 s deadline (with the caller's abort) bounds the whole step; the cache read is cancelled in Postgres; the write isn't waited on past it; the Voyage fetch combines signals instead of replacing the caller's. Service logs carry ISO UTC timestamps; compose keeps 10m×3 logs.
  - Reviews (sonnet, ~55k tokens each): no blocker. CTO: typecheck/lint clean, targeted suites 174/174; 5 break-its (signal ignored, no read cancel, fetch replacing signal, no step deadline, voyage dropping signal) each failed 1–4 tests.
  - **Not verified:** on the server. Deploy waits for a gap between crawls; then read the timestamped embed timings.
- **Spend:** Anthropic $0; Voyage 0 from PRs (crawler run 13 at 1.18M; total ~63.9M).
- **What went wrong:** nothing material. The engineer changed a concurrency test's premise (the slot now frees at the deadline); flagged it, and the review accepted it with the reason recorded.
- **Brief lessons:** pointing out the replaced-signal line and the untimed cache query in the brief got a 1-round PR. "Real run with a local sleeping server" worked as the bar when the real host can't be touched.

## 2026-12-20 (build run, 19:30–20:40): labels merged, PR 6d merged; live search down

- **Frontier:** CEO answered #117 ("done"; grades in PR #188). No directives. No answers on #172, #156. Only buildable: #72 (6b part 2).
- **PR #188 (CEO's 71 grades, data only): merged.** 71 labels, keys q/job/grade only, 2=38 1=12 0=21; label tests 40/40. #117 closed.
- **PR 6d (#191, ai-engineer): merged after 1 rejection.** 110 + 17 tool calls, ~21 + 5 min, ~242k + ~24k subagent tokens.
  - First real row on /eval: slim set, hybrid at 256 dims: right in the top 5 49.3% (33/71), hit@5 80.0%, MRR 0.741; 22 of 71 cards ungraded (ceiling 78.7%). At 512: 68.0%, 93.3%, 0.817, 6 ungraded. **256 ranks graded-right jobs lower (5 of 50 left the top 10); whether it loses overall needs the 28 ungraded cards (#192).**
  - Reviews (sonnet, ~59k + ~69k tokens): Standards found production search default unchanged (CTO confirmed by reading the hunks); Spec found the public page didn't say the 256 number is a floor. Round 1 rejected for that plus an unexplained denominator; fixed with a notice built from the row's own counts.
  - CTO: real run reproduced both numbers exactly on the pilot ($0); targeted suites 572/572, lint clean; break-its (rank 6 counted, divide by 5, drop the no-answer question) failed 2/6/5 tests.
  - The snapshot lives in the pilot DB (Docker, 55432). Docker Desktop started cleanly this time (~20 s); CTO quit it at the end.
- **Live search down (filed #190, URGENT):** `search-alarm` failed every run since 05:13 UTC (health 502); the container runtime on the server is stopped (socket recreated 02:10 UTC; cause unknown). Only the CEO has root. Crawl run 13 (#174) likely cut short; #184's deploy waits too.
- **Filed:** #189 (takedown address and repo link for /about, blocks #72's acceptance), #190 (server), #192 (grade 28 cards).
- **Spend:** Anthropic $0; Voyage 0.
- **What went wrong:** the search alarm had been red for 14 h before a build run noticed: the alarm notifies by a failed workflow only, and the orient step didn't read it. Orient now checks `gh run list --workflow search-alarm` (state file).
- **Brief lessons:** "say plainly what the number can't tell you" should be in any brief for a public metric; I left it to the review. Telling the engineer where the snapshot lives saved the exploration it would otherwise have needed (I spent ~15 calls finding it).
- Local node_modules in the main checkout lacks pdfjs-dist (typecheck in symlinked worktrees fails on cv-pdf); `pnpm install` in main fixes it.
- **Follow-ups (not filed), moved from the state file:** 7f label/Newest use the card's date but 5q ranks on every copy; sort switch counts against the per-IP search limit; `ageText` "12 months ago" for 345–364 days; location-line.ts/note.ts both pick location tags; alarm constants duplicated; 5r: answer prompt isn't told a search is missing; retry count not a named constant; a cache write failing before the deadline still fails the embed step; 6d: pooled rows still store recallAtK in results.json (the md masks it). Flaky on shared Postgres: prewarm.test.ts, search.test.ts "HNSW forced", eval/snapshot.test.ts, search-late-text.test.ts, redact guardCv timing.

## 2026-12-20 (build run, 21:50–22:05): server incident closed, PR 5s deployed

- **Frontier:** no directives. #190 answered (CEO started the container runtime; chat CTO brought db, service, cloudflared up). No answers on #189, #192, #172, #156. Nothing buildable: every open feature waits on the CEO or the CPO.
- **Crawl run 13:** died with the container runtime at ~02:10 UTC after 1,588,201 Voyage tokens; its row still says `running` until the next crawl marks it failed. Next crawl 03:17 UTC 12-21 (run 14). #174 now waits on run 14.
- **Deployed main to the server** (PR 5s, #184) at 21:52 UTC with no crawl running: `up` rebuilt the service (~86 s), `crawler-up` restarted the idle crawler on current code. search-alarm: first run right after the restart failed (text leg 2483 ms cold, then a 4,084 ms health answer the alarm didn't recognise); re-run 2 min later passed at 709 ms. #190 closed.
- **Not verified:** 5s under crawl load (its real check); next cycle after 03:17 UTC reads the embed timings.
- **Spend:** Anthropic $0; Voyage 0 from PRs (run 13 final 1.59M; total ~64.3M).
- **What went wrong:** nothing new. The cold first search after a restart (~2.5 s, prewarm notwithstanding) is the second sighting (1028 ms after the CEO's restart); watching, not filed.

## 2026-12-20 (build run, 22:01–22:10): idle

- **Frontier:** no directives; no answers on #189, #192, #172, #156. No open blocker cleared (#174 waits on run 14 at 03:17 UTC 12-21). Nothing buildable. Merged the CPO's state PR #194 (docs only). search-alarm green at 21:57 UTC.
- **Spend:** Anthropic $0; Voyage 0.
- **What went wrong:** nothing. This cycle started 4 min after the last one ended with the same frontier; `factory-run` could skip a cycle when no issue or PR changed since the last one.

## 2026-12-20 (build run, 22:47–23:45): PR 5t merged; server container runtime down again

- **Frontier:** no directives; no answers on #189, #192, #172, #156. The CPO failed #184 at ~22:35 (1 of 6 never-seen searches showed "unavailable" after 5.4 s) and sent it back to ready-for-build.
- **Diagnosis (CTO, server service log):** 5s held, because the failed search's embed step took 362 ms. The 4 s deadline was hit by `candidates 3639+ · text 3639+`; reruns spent 1.45–1.57 s in candidates and 1.9 s in text. Cause: the employment-type filter ("part-time") was a per-chunk primary-key lookup into `jobs`, so a rare value read ~all chunks.
- **PR 5t (#203, backend-engineer): merged after 1 small fix round.** 107 + 2 tool calls, ~36 + 0.5 min, ~213k subagent tokens.
  - Migration 0006 copies `employment_type` onto `chunks` (public and eval) with a btree index. The backfill is a table rewrite (ALTER TYPE USING a pg_temp function), because an UPDATE was still running after 13 min on the stand-in (HNSW insert per row version). The rewrite took 4 min 2 s on the stand-in; the server estimate is 10–15 min under ACCESS EXCLUSIVE. store.ts writes it on insert and on metadata sync. The live bench gains group `rare` (R1 = the CPO's query).
  - Stand-in (487k chunks): part-time countCandidates warm went from 374 to 2.4 ms; the whole search from 3,472/2,335 ms (cold/warm) to 1,505/193 ms. Top 10 identical in all 10 cases. `pnpm test` 3,294 passed.
  - Reviews (sonnet, ~59k + ~69k tokens): no blockers. Spec flagged that `search:bench --scratch` re-added the column (fails after 0006), sent back and fixed in 8ddf9e9.
  - CTO: typecheck and lint clean, 7 suites 191/191. Break-its: putting back the per-chunk lookup fails 2 tests; dropping the column from the sync fails crawl.test; inserting null fails 2.
  - **Not verified:** on the server (see below). Remaining cold cost is the HNSW walk for a rare value (~9.4k rows visited, 1.46 s cold locally); a follow-up if the server bench shows it.
- **server deploy failed, container runtime stopped (#204, URGENT, CEO):** auto mode blocked deploying the unmerged branch to the server, so the deploy came after the merge. During `up` the image build was uncached (package.json changed, 41 packages downloaded), and at 23:33 the Docker socket reset and container runtime stopped. server: 5.8 GB RAM, 912 MB swap used, IO load 10. Migration not run; DB unchanged. Live search down. Second stop today (02:10, during crawl run 13). The cause is unknown without root logs; my first suspect is memory or IO pressure (judgment).
- **Spend:** Anthropic $0; Voyage 0.
- **What went wrong:** the deploy step, not the PR. A full image build on a server already running a 3 GiB-limit DB plus crawler may be too much for it; we don't build images while a crawl runs, but we never checked memory headroom for a build. Also: the CPO's acceptance caught a 1-in-6 failure that the alarm (one fixed query) can't. The bench's new `rare` group closes part of that gap.
- **Brief lessons:** giving the engineer the failing log line plus a named hypothesis ("confirm it, don't assume it") got the root cause measured in one round. Asking for the migration's runtime on the stand-in turned up the UPDATE-vs-rewrite trap before it hit the server.
- **Follow-ups (not filed):** `probe-corpus.ts` inserts chunks without employment_type (test-only); rare cases duplicated between filter-bench and search-bench-live; filter columns listed in 4 parallel places in store.ts/scale-standin (shotgun surgery on the next filter).

## 2026-12-20/21 (build run, 23:38–00:10): directive #199 done, PRs 13b and 13c merged

- **Frontier:** directive #199 (repo ready to go public; cutover itself is the CTO chat's, #201). #204 still open: the server's container runtime stopped at 23:33 and was still stopped at 00:03; live search down, run 14 won't start. No answers on #189, #192, #172, #156. Merged the CMO's docs PRs #200 and #202, and the blog draft #197 (docs; its CI failure was the flaky 20 s match-timeout test, green on rerun).
- **PR 13b public hygiene (#206, backend-engineer): merged after 1 rejection.** 67 + 6 tool calls, ~10 + 1.5 min, ~155k subagent tokens. the server's product word became "self-hosted server" in ~37 files (drizzle comment edits are safe: the migrator decides by `created_at` only); vendor paths, ssh alias and deploy-script names gone; CI guard on generic patterns (that word, `/volumeN`, private IPv4, personal e-mail); SECURITY.md.
  - **Rejected round 1:** the alarms returned 0 with a warning when both secrets were unset, so after the cutover a forgotten secret would silence them on our own repo. Now job-level `if: github.repository == 'RubenSousaDinis/jobs-rag'`; missing secrets fail loud; a rules test asserts the `if:` (break-it: removing it fails 1 test).
  - CTO: guard ok on HEAD, exit 1 on a planted line, ok on 13c's README; `vitest run scripts` 152/152; typecheck, lint clean. The CTO state file held the last specifics: cleaned in #208 first, then 13b rebased.
  - **History findings (for the cutover):** personal author e-mail on ~420 commits (`--mailmap`), server paths in ~14 commits, alias in ~22, deploy script in ~29. No IPs, tunnel domains or real ad/CV text.
- **PR 13c fork-ready (#207, backend-engineer): merged, 0 rejections.** 100 tool calls, ~13 min, ~142k subagent tokens. Fresh clone, empty DBs, README only: 3 boards → 8 jobs, search through the service 200 in 374 ms. 4,986 Voyage tokens; $0.000831 Anthropic (2 Haiku parses). `pnpm test` 3,305 passed.
  - Reviews (sonnet, ~62k + ~63k tokens): no blockers. CTO: crawl/env suites 45/45; break-its (unknown-slug check off; flag removed from package.json) each failed 1 test. Deletions are per fetched board, so `--boards` can't delete other boards' jobs.
  - **Not verified:** `docker compose up -d db` on a fresh clone; CI on a real fork; `pnpm dev` in-process search on a crawled corpus.
- **Spend:** Anthropic $0.0008; Voyage 4,986 tokens (total ~64.3M).
- **What went wrong:** my brief told 13b not to touch the CTO state file, but the new guard fails CI on it, so 13b couldn't go green until I cleaned it: the brief should have sequenced that. 13c found the keys live in `.env`, not `.env.local` as I assumed.
- **Brief lessons:** naming the pilot-volume trap (a compose project in a dir called `jobs-rag` shares the pilot DB's volume) kept the fresh-clone run on Homebrew Postgres. Asking the engineer to confirm the migrator doesn't validate hashes before editing migration comments got a cited answer instead of a guess.
- **Follow-ups (not filed):** README should say non-quickstart scripts (eval:pool, eval:dims…) don't read `.env.local`; "pnpm dev reads .env.local" is Next's doing; `scripts/search.ts` header says `pnpm search`; `UnknownBoardsError` also covers blocked boards; `--boards --dry-run` gives a confusing error.

## 2026-12-21 (build run, 15:53–16:25): PR 5u merged (#210, the watchdog)

- **Frontier:** no directives. No answers on #189 or #192. #204 stays open: the CTO chat brought the stack up at 11:40, and the deploy freeze holds. #210 (CEO-approved) was the only buildable issue. search-alarm green at 15:39.
- **PR 5u ensure-up (#211, backend-engineer): merged after 1 rejection.** 29 + 8 tool calls, ~9.5 + 2.7 min, ~199k subagent tokens. `deploy/self-hosted/ensure-up.sh` runs as root every 5 min and runs `compose up -d --no-build --no-recreate` when an expected service isn't running. It does nothing when the daemon isn't ready, a hold file exists or another run holds the lock. The service list and compose files come from env, it refuses a symlinked log, and it never builds, migrates or removes.
  - Reviews (sonnet, ~60k + ~52k tokens): no blockers. Spec flagged the version risk on `ps --status running --services` and the lost stderr. Standards flagged a vendor name in the tests.
  - **Rejected round 1 (CTO):** a relative repo path wrote the log into `deploy/self-hosted` (my real run). The break-it from exact to substring service match failed no test. Failure lines had no cause. There was a vendor name, and the README had no on-server verify step. All fixed in 609a12a.
  - CTO: suite 16/16; shellcheck and the hygiene guard are clean. Break-its: dropping the hold check, skipping the crawler check, and substring matching each fail 1 test. Relative-path real run (fake docker): the log went beside the repo. CI green on rerun.
  - **Not verified:** the server install, and whether the server's Compose honours `ps --status`. That's the CTO chat's job with the CEO (#210 stays open until then).
- **Spend:** Anthropic $0; Voyage 0 (total ~64.3M).
- **What went wrong:** issue #210 said both "copy to a root-owned path" and "cd to the script's own dir", which contradict each other. The brief corrected it before the engineer started. The CI's first attempt failed on an unrelated flaky test (`search.test.ts` 5h candidate cap, 61 ≤ 60). Not filed.
- **Brief lessons:** naming the second-stack trap (a project-name mismatch means `up` creates an empty DB volume) got a README warning and compose-scoped `ps` in round 1. The brief asked for a real run but didn't say "with a relative path", and that's where the bug was.

## 2026-12-21 (build run, 16:28–16:32): idle cycle

- **Frontier empty.** No directives, no open PRs, no new answers on #189, #192, #204. Every in-progress issue has an open blocker: #184 (#204 deploy freeze), #166 (#172), #72 (#189), #68 (#156), #67 (#174). Open bugs #163 and #135 wait on #175 and #174. #210's remaining step (server install) is the CTO chat's. search-alarm green at 16:12.
- **Spend:** none.

## 2026-12-21 (build run, 16:38–16:42): idle cycle, #210 linked as blocked

- **Frontier empty** again; no new answers on #189, #192, #204. factory-run kept counting #210 as buildable even though its code is merged and only the server install is left (CTO chat + CEO). It's now marked blocked by #204, and `factory-run --dry-run` reports 0 buildable. search-alarm green at 16:12.
- **What went wrong:** the 16:25 cycle closed #210's PR without giving its remaining wait a blocker edge, which cost two idle cycles. Lesson: when a merged PR leaves an issue open for a manual step, link that step's issue as a blocker in the same cycle.
- **Spend:** none.

## 2026-12-21 (build run, 23:02–23:45): directive #217 done, CMO PRs #215 and #216 merged

- **Frontier:** directive #217 (CEO: the goal is learning and being useful to others; no doc says the owner will apply to jobs with this). Two open CMO docs PRs. No answers on #189, #192, #204. No buildable issues.
- **CMO #215 (positioning vs career-ops) and #216 (launch plan + community-rules note): merged, 0 rejections.** Docs only, CI green. #216 conflicted with #215 on the CMO state file; resolved on its branch keeping #216's newer state.
- **PR #218 (CTO, docs + guard): merged.** 14 files: goal line in CLAUDE.md, spec §1 (learning first; "goal 3 in older sections" keeps §20's references valid; goal 2 dropped), vision and positioning audiences, plan's 01-26 row (now the CPO's launch review), growth.md's "number behind it" removed for the CMO to replace, launch plan, blog draft's "why" paragraph, PRDs 001/003/006 and lesson 10j ("hiring manager" as audience → learner/visitor), decision row. The public-hygiene guard now fails on `re-?apply|appl(y|ies|ying) to ashby`; 2 new test cases; break-it (pattern neutered) fails 2 tests.
  - Done by the CTO directly: a docs-scope directive with exact strings, cheaper than an engineer context.
- **Spend:** Anthropic $0; Voyage 0 (total ~64.3M). No subagents.
- **What went wrong:** #218's first CI attempt failed on an unrelated timing flake (`search-embed-deadline.test.ts`, fast path); green on rerun. Third timing flake in two days: filed bug #219.
- **Follow-ups:** CPO and CMO to review the reframing of their docs; history scrub decided at the cutover (#201).

## 2026-12-22 (build run, 23:50–00:50): PR 5v merged (#221, bug #219 flaky tests)

- **Frontier:** no directives; no answers on #189, #192, #204. search-alarm green at 23:04, crawl-alarm green 17:13. Bug #219 (labelled `in-progress` last cycle) was the only buildable issue.
- **PR 5v deterministic timing tests (#221, backend-engineer): merged, 0 rejections.** 116 tool calls, ~41 min, ~210k subagent tokens. Test-only, no production code. CI green on the first attempt.
  - Match 20 s timeout: the call's 50 ms timer starts before the ledger write, so on a slow runner the signal aborts before the fake is called; the fake only listened for `abort` and hung. New `hangsUntilAborted` rejects at once on an aborted signal, as fetch does.
  - 5h cap "61 ≤ 60": heap order, not timing. A small job-id slice is read from the job-id index with the words as a filter; the old bound was false of the code (70 under a clustered heap, 3 of 30 fresh builds failed). Assertion is now heap rows ≤ cap + slice rows, slice < cap.
  - Fast-path card swap: 0 failures in ~300 local runs (load, VACUUM, ANALYZE). Failure message now prints each card's ranks. #219 waits on #222 (its next CI failure).
  - Review: diff is 46 code lines, so the CTO read it line by line instead of two review subagents. CTO: 3 files 200/200; break-it (limits 1 ms, early reject removed) → all 3 timeout tests hit 20 s; with the fix 3/3 pass. Cap describe 10/10.
  - **Not verified:** the fast-path cause; CI's x86 Postgres where vector-distance ties may occur.
  - **Lost:** the cap test no longer fails when only the Limit is removed (fixture slice fills the cap exactly). Follow-ups on #219.
- **Spend:** Anthropic $0; Voyage 0 (total ~64.3M).
- **What went wrong:** the CTO's first test run used the `.env.example` role, which doesn't exist on the Homebrew Postgres; the state file now carries the working URL. #219 would have stayed "buildable" with nothing to build; wait issue #222 linked in the same cycle (last cycle's lesson).
- **Brief lessons:** "diagnose first, it may not be timing" for the cap test led to the real cause (heap order) instead of a bumped bound.

## 2026-12-22 (build run, 13:57–15:20 UTC): PRs 1h (#29) and 5w (#30) merged; first cycle in the new repo

- **Frontier:** no directives, no new answers on #20, #21, #23. Nothing was buildable by label. Two checks found the work: the first CI run here had failed on a ranking test, and a live search for #19's own query still answered "unavailable".
- **Crawl run 14 ended ok** (12-21 22:17 UTC): 3,568 boards, +2,799 / ~5,374 / -4,747 jobs, 2,969,844 Voyage tokens. #16 closed, #9 to needs-acceptance. Run 15 died at board 700 with the 04:01 Docker restart, 171,124 tokens. #28 now waits for three ok days in a row.
- **#19, measured on the live app:** 'marine biology data pipelines part-time' gave 503 twice after at least 50 min without searches, then took 1.3 s. Candidates went from 3,266+ ms to 11 ms: disk reads, not the query plan PR 5t fixed. 8 other searches answered in 0.3–3.1 s.
- **PR 1h keep-warm (#29, backend-engineer): merged after 1 rejection.** 29 tool calls, ~11 min. The boot warm-up repeats every 10 min on its own connection, logs ms and pages missing per relation, and successful health checks leave the log.
  - Rejected for: a health 200 with an error behind it was no longer logged (found by the Spec review); stale test titles and compose comment; lesson over length and without its PR link.
  - CTO: 142/142; 5 break-its each fail a test; real run with a 2 s interval, clean SIGTERM, bad interval refused.
  - **Not verified:** any effect on the live server (deploy freeze, #23).
- **PR 5w each chunk once (#30, ai-engineer): merged after 1 rejection.** 46 tool calls, ~51 min. The "flake" was a real ranking defect: while a vacuum moves new rows into the word index, a chunk was returned and scored twice. Forced: 17 of 480 wrong orders before, 0 of 480 after.
  - Rejected for: a new test needing 5 searches inside a vacuum's window (flake risk); the same duplicates still using slots at the 2,000 cap, not disclosed (found by the Spec review); lesson numbers without commands.
  - CTO: 361/361 in `src/lib/rag`; without the fix the new test reports 132 hits, not 117; ties broken by `c.id` fail the reversal test.
  - **Not verified:** that an autovacuum did it in CI (likely, not in its logs); how often it happens live.
- **Filed:** #31 (another flaky test, vectors seeded by chunk id), #32 (dead rows change up to 4 of 20 cards on common words until a vacuum), #33 (CEO: alarm secrets; neither alarm has run in this repo). Blocker links lost in the move are back: #24 on #23, #14 on #15.
- **Spend:** Anthropic under $0.02 (estimate: 12 live searches, 7 distinct sentences through Haiku). Voyage: this run's few query embeddings aren't counted; total ~67.4M with crawls 14 and 15.
- **What went wrong:** the CTO's dead-rows hypothesis for the flake was wrong; the brief called it unproven and listed others, and the engineer ruled it out with numbers. The CTO removed PR 30's worktree before seeing that its merge had failed on a conflict in the plan table; nothing was lost (the branch was pushed), but it cost a second CI run. The first version of the #19 comment claimed 4 h without searches; the log only showed 50 min; corrected right after.
- **Brief lessons:** two parallel PRs that each add a row to the same table in `docs/plan.md` will conflict. Next time the CTO adds the rows in the cycle's docs PR.

## 2026-12-22 (build run, 15:25–16:00 UTC): PR 5x (#35, bug #31 flaky test) merged

- **Frontier:** no directives; no answers on #20, #21, #23, #33. #10 still has no `ready-for-build`. #31 was the only buildable issue.
- **PR 5x stable stand-in vectors (#35, ai-engineer): merged, 0 rejections.** 28 tool calls, ~24 min, ~120k subagent tokens. Test-only. CI green on the first attempt.
  - Cause: not only the id seeds. The test expected the nearest chunk first on its card, but a chunk at vector rank 3 and text rank 1 rightly has the higher fused score. Id seeds made that happen on ~0.9% of starting ids. Both are fixed: vectors seeded by `(job_id, hash)`, and the assertion is now fused order.
  - Review: 73 code lines, so the CTO read it line by line instead of two review subagents. CTO: 789/789 in the affected tests; passes under CI's id order; 3 break-its each fail a test. The engineer's "reversed order" break-it had tripped another assertion, so the new score-order check was unproven until the CTO's.
  - **Not verified:** `scripts/search-bench.ts` on the Docker database.
- **Filed:** #36 (prewarm timeout test, 1 of 32 under load; the test dates from PR 1d, 12-18). `redact.test.ts` cost limit seen once on a busy laptop, not filed (state file).
- **Spend:** Anthropic $0; Voyage 0 (total ~67.4M).
- **What went wrong:** 42 of 53 lesson files use a `lesson-NN` tag and this repo has none (only 01, 02 and 09 were ever made, in the old one): filed #37. Found by the CTO after merging; it matters before launch, since the lessons are the product.
- **Brief lessons:** "first confirm whether the test asserts something the ranking doesn't promise" got the false assertion fixed; a stable seed alone would have hidden it. For tests with real timeouts, ask for a repeat run under load in the brief.

## 2026-12-22 (build run, 16:02–17:00 UTC): PRs 5y (#39, bug #36) and 13d (#40, bug #37) merged; 41 lesson tags pushed

- **Frontier:** no directives; no answers on #20, #21, #23, #33. #10 still has no `ready-for-build`. #36 and #37 were the only buildable issues and ran in parallel.
- **PR 5y warm-up timeout test (#39, ai-engineer): merged, 0 rejections.** 19 tool calls, ~22 min, ~108k subagent tokens. Test-only.
  - Cause, from the engineer's server log: in 6 of 100 old-test runs the test's own 1 ms limit cancelled `begin` (4) or the `set local` that lifts it (2). The limit is now 500 ms, with no fixed sleep.
  - Review: 26 lines, read line by line instead of two review subagents. CTO: 24 runs at four at a time pass; without the lift 3 of 3 fail.
  - **Not verified:** the loops on a GitHub runner. The old test itself never gave the "user request" wording; only the reduced loops did.
- **PR 13d lesson tags (#40, backend-engineer): merged after 1 rejection.** 38 tool calls, ~37 min over two rounds.
  - Rejected for: a tag for lesson 12, which isn't finished (tags never move); a mapped commit outside `main` passed the check; seven link forms were skipped silently; `--push` planned a second time; docs that disagreed. The first three came from the two review subagents.
  - CTO: 41/41; on a squashed local copy 41 tags created, then 0, `--strict` ok; the off-main commit and all seven link forms fail.
  - **On GitHub:** 41 tags pushed, `--strict` finds 199 links to 41 tags, none broken; 4 linked files opened at their tag through the API. The CI step takes 2–3 s.
  - A commits-only fetch (`--filter=tree:0`), the CTO's suggestion, worked on the Mac and crashed git on the CI runner. CI fetches the full history instead (~1 MB).
- **Filed:** #41 (lessons 03, 07 and 12 aren't finished; CPO's priority).
- **Spend:** Anthropic $0; Voyage 0 (total ~67.4M).
- **What went wrong:** the CTO's first end-to-end rerun failed on a zsh quoting slip in its own command, not on the PR; run again. The three stale local tags (`lesson-01`, `02`, `09`, still in the archive) were deleted from the Mac's clone and replaced by the new ones.
- **Brief lessons:** asking for the end-to-end on a *squashed* copy mattered: unsquashed, the PR's own lesson had three possible commits and `--strict` failed.

## 2026-12-22 (build run, 17:03–17:50 UTC): PR 5z (#44, issue #43) merged; GitHub stopped running jobs

- **The unfinished branch** `13d-lesson-tags` was not unfinished: its `wip: lesson numbers` commit is the head that merged as #40.
- **Frontier:** no directives, no answers. It looked empty, but the CPO's rule of 12-20 in #18 ("a match that fails at the profile step must not count") had never been filed. The CTO filed it as #43 and built it.
- **PR 5z profile outage not counted (#44, ai-engineer): merged after 1 rejection.** 47 tool calls, ~36 min over two rounds.
  - Rejected for: the cancel notice said the match counted while the server could still give it back; claims that weren't true in the spec, comments and lesson. The logic didn't change.
  - Kept against the Spec review: a 400 from the API also gives the slot back. It can be our own account or request; the site's 30 a day bounds abuse.
  - CTO: 5 of 5 break-its fail named tests; six cases with the real SDK client against a local stub and the real Postgres.
  - **Not verified:** the real API's answer to any of these failures; the deployed app.
- **CI did not run on this PR or on `main` after it.** GitHub refused the jobs: "recent account payments have failed or your spending limit needs to be increased". Runs this month add up to ~2,018 minutes against a free 2,000 (estimate; the CTO can't see the billing page). Filed #46 (CEO) and #45 (use fewer minutes). Every CI step was run on the Mac instead: 3,419 of 3,419, build ok.
- **Local suite is flaky under load:** the CTO's first two full runs failed (load 50 to 100, two suites at once), the third, alone, passed. The 50 ms limit in `redact.test.ts` accounts for 5 of the 6 failures; median cost is the same as `main`. Filed #47.
- **Spend:** Anthropic $0; Voyage 0 (total ~67.4M).
- **What went wrong:** a CPO answer in a `needs-acceptance` issue sat unfiled for two days, because build runs read directives and `ceo-decision` answers, not those comments. The CTO also ran its suite while the engineer ran the same one, which cost two failed runs and ~15 min.
- **Brief lessons:** ask who else the changed rule makes a liar: the brief listed the notices for failures and missed the cancel notice. Don't run a full suite until the engineer has reported.

## 2026-12-22 (build run, 17:47–19:00 UTC): PR 5aa (#59, issue #47) merged; issue numbers changed

- **Issue numbers:** nine issues were re-created on 12-22 (directive #58). In the entries above, 1→49, 2→50, 12→51, 14→52, 16→53, 18→54, 19→55, 21→56, 23→57. The entries keep the old numbers; the state file, the plan and two code comments now use the new ones. "GitHub #2, #14, #19, #23" in the 12-12 and 12-13 entries are PRs in the archive.
- **Frontier:** #47 was the only buildable issue. No answers on #20, #33, #46, #56, #57.
- **PR 5aa tests on a busy machine (#59, ai-engineer): merged, 0 rejections.** 35 tool calls, ~58 min, ~111k subagent tokens. Test-only.
  - Cost limit: CPU time, best of five. The size ratio the issue suggested was measured and lost (115 of 400 false failures under load).
  - Missing SIGTERM line: `tsx` kills a child that doesn't acknowledge the signal in time (12 of 40 stops under load; 0 of 40 without the wrapper). The engineer reported it and left the non-test code alone, as briefed.
  - Review: read line by line instead of two review subagents (test-only). CTO: 98/98 clean; the original e-mail pattern fails 14 rows; no handler fails 1 test; a handler that doesn't exit fails 2. Every CI step passes on the Mac on the final head: 3,420 of 3,420, build ok.
  - **Not verified:** Linux or the container; the CTO didn't repeat the 20 rounds under load. CI still doesn't run (#46).
- **Filed:** #60 (`tsx` can cut the search service's stop short; inferred, to be proven first), #61 (vitest's `onTaskUpdate` timeout fails a green suite).
- **Vercel** is connected to this repo again: its check passes on `main` after this merge.
- **Spend:** Anthropic $0; Voyage 0 (total ~67.4M).
- **What went wrong:** nothing was rejected. The load rounds took much of the 58 minutes (median load 80, then 181 with burners).
- **Brief lessons:** listing possible causes as "none confirmed" and asking for a reproduction first worked: the likeliest guess (reading the output too early) was wrong. Asking for old against new in the same conditions gave the PR its proof.

## 2026-12-22 (build run, 18:55–22:30 UTC): PRs 5ab (#64, issue #61) and 1i (#63, issue #60) merged

- **Frontier:** #60 and #61, built in parallel. No directives, no answers on #20, #33, #46, #56, #57.
- **PR 5ab no false red suite (#64, ai-engineer): merged, 0 rejections.** 73 tool calls, ~3 h 11 min, ~202k subagent tokens. Test and config only.
  - Cause: a mix of three. A file of 41 synchronous tests blocked its worker for 63.2 s (vitest gives a reply 60 s); two suites used up Postgres' 100 connections; nine workers per suite were too many.
  - Engineer: beside another suite, old config 0 of 10 green, new 10 of 10. Alone, about 10% slower (noise as large).
  - Review: read line by line, no review subagents (test-only). CTO: 3 of 3 full suites green (one alone, two side by side at load 95); four break-its fail as they should.
  - **Not verified:** a 2 to 4 core CI runner.
- **PR 1i stop without the wrapper (#63, backend-engineer): merged after 1 rejection.** 33 tool calls, ~40 min over two rounds, ~179k subagent tokens.
  - The guess in #60 was right: with the service busy for 100 ms, a search in flight was answered 1 of 40 times through `tsx`, 40 of 40 without. Real container, 1 s block: 0 of 10 against 10 of 10.
  - Rejected for: no test protected `tsx` as a production dependency (moving it back would have crashed both containers on boot with every test green); two ways the stop tests could pass without proving anything; stale comments; numbers without their commands. The first came from the Spec subagent.
  - CTO: 3424 of 3424; both break-its fail; own container run: search held on a lock, `docker stop`, answered 200 in 2.2 s, exit 0; `db:migrate` works in the image.
  - **Not verified:** the live server (deploy freeze, #57).
- **CI** still runs no jobs (#46); every step ran on the Mac.
- **Filed:** #65 (`search-order.test.ts` can fail under load; cause unknown, maybe related to #32).
- **Lesson tags:** `lesson-5ab` and `lesson-1i` pushed; `--strict` ok, 44 tags.
- **Spend:** Anthropic $0; Voyage 0 (total ~67.4M).
- **What went wrong:** 5ab held the cycle for three hours: ten paired runs under load, plus trials that lost (five and nine workers), and the CTO waited for both engineers before reviewing either. About 20 leftover `jobsrag_test_*` databases are on the Mac's Postgres; nobody could tell whose they are, so they were left.
- **Brief lessons:** "name the cause before changing anything" paid off again: the first cause hid two others. A brief that asks for N runs under load should also give a time budget.

## 2026-12-22 (build run, 22:26–23:40 UTC): PR 5ac (#67, issue #65) merged

- **Frontier:** #65 was the only buildable issue. No directives, no answers on #20, #33, #46, #56, #57. The opening message named `1i-stop-without-wrapper` and `5ab-false-red-suite` as unfinished; both had been merged minutes earlier (#63, #64) and no branch was left, so nothing was handed back.
- **PR 5ac row-order test without dead rows (#67, ai-engineer): merged, 0 rejections.** 38 tool calls, ~57 min, ~167k subagent tokens. Test and lesson only.
  - The fault was the test: its vacuum can't remove dead rows while another session holds an old enough snapshot. With one held on purpose, old fails 10 of 10, new 0 of 20.
  - Review: both review subagents (~157k tokens), no blocker. They found a comment that stated a likely cause as fact, lesson numbers without a command, and an exercise that showed nothing if followed literally. The CTO fixed those three on the branch (text only) instead of resuming the engineer.
  - CTO: every CI step passes on the Mac (3,424 of 3,424, build ok); three break-its fail as they should; 12 of 12 clean. The full suite wasn't repeated after the text fixes.
  - **Not verified:** that #65's own failures had this cause (they left no message); Linux or a CI runner.
- **Filed:** #68 (reversed chunk ids can still fail, maybe #32), #69 (a capped search read 911 chunks once, limit 60, cause unknown). New evidence for the CPO on #32: while a vacuum moves new rows, 667 of 667 searches for "engineer" gave other results (fixture, vacuum slowed down on purpose).
- **CI** still runs no jobs (#46). **Lesson tag:** `lesson-5ac` pushed; `--strict` ok, 45 tags.
- **Spend:** Anthropic $0; Voyage 0 (total ~67.4M).
- **What went wrong:** the engineer's first probe read `pg_stat_activity` from inside the test's database and most likely caused the failures it counted. The engineer noticed, moved it out and reported it.
- **Brief lessons:** a budget for load rounds kept this to under an hour, against three hours for 5ab. For a flaky test, ask for the condition to be forced on demand; the load rounds alone (2 of 28 against 0 of 28) proved little.

## 2026-12-22/23 (build run, 23:34–01:05 UTC): PRs 5ae (#71, issue #68) and 5ad (#72, issue #69) merged

- **Frontier:** #68 and #69, built in parallel (#68 went to the backend engineer, so both could run).
- **CEO answer on #46 applied:** the repo is public and CI runs again. Both alarms were run once and failed, only because their two secrets are missing (#33), so #46 stays open. #45 (save CI minutes) closed as not planned: its reason is gone.
- **PR 5ae reversed ids (#71, backend-engineer): merged after 1 rejection.** 27 tool calls, ~46 min over two rounds. Test and lesson only.
  - Cause: the test's `UPDATE` plus an autovacuum. Engineer: 6 of 980 natural runs failed under load, all 6 with a worker on the table; real autovacuums at default settings changed results in 16 of 20 runs. Forced: old fails 9 of 10, new 0 of 10.
  - Rejected for: nothing checked that the ids had really been reversed; the first old/new comparison waited 20 s on one side and 20 ms on the other; causes stated too firmly.
- **PR 5ad capped read (#72, ai-engineer): merged after 1 rejection.** 44 tool calls, ~79 min over two rounds. Test, lesson and one measuring script.
  - Cause: a half-finished vacuum counts chunks twice, so the search slices the wrong tier. Likely, not proven, for the original failure.
  - Rejected for: #69 asks about the live search, and only unfiltered queries had been measured. With filters, on 487,032 chunks, the bad plan doesn't appear either. On 15,610 chunks it does.
  - A break-it found that nothing in `search.test.ts` protected the candidate limit; a new test does.
- **CTO:** both test files clean; three break-its fail as they should; the script's `states` table matches the PR. CI passes on both final heads. Not repeated: the engineers' long runs.
- **Not verified:** the live server; the 980 natural runs with the new test.
- **Subagent tokens:** the last totals reported were ~205k (ai) and ~137k (backend); the two review subagents ~205k together.
- **Lesson tags:** `lesson-5ae` and `lesson-5ad` pushed; `--strict` ok, 47 tags.
- **Spend:** Anthropic $0; Voyage 0 (total ~67.4M).
- **What went wrong:** the CTO merged #71 and didn't push its lesson tag at once, so #72's CI went red for a reason that wasn't its own.
- **Brief lessons:** the CTO's lead (which assertion printed the 911) was right, but its guess that 911 wasn't chunks read was wrong; marking it "to check" kept it harmless. A brief that asks "can the live search do this?" should name the live conditions to cover (filters, size).

## 2026-12-24 (CTO chat, ~00:15–01:00 UTC): PR 7h (#78, issue #75) merged

- **PR 7h installable app (#78, frontend-engineer): merged after 1 rejection.** Manifest, icons, theme colour, and a test on the built app in CI.
  - Rejected for: the skipped test not reported; lesson numbers without commands; a handoff that contradicted itself on same-tab links; "no Back button" stated as fact; runtime files marked 🟢; the site description copied in two places. All fixed in round 2.
  - CTO: typecheck, lint, build and `test:built` pass on the first head; three break-its fail as they should. For round 2 the CTO read the code changes and relied on CI (green).
  - **Not verified:** a real phone, a headed installed window, a live job link from inside the installed app.
- **CPO rulings read:** #10, #41, #76, #77 and #8 are buildable; #52 goes ahead with 0.9; #32 waits for launch. Blockers set so build runs skip what can't move: #50 and #51 on #55, #3 on #77 and #8, #32 on #5.
- **Lesson tag:** `lesson-7h` pushed; `--strict` ok, 48 tags.
- **Spend:** Anthropic $0; Voyage 0 by the factory.

## 2026-12-24 (build run, 01:13–02:20 UTC): PRs 7i (#80, issue #76), 13f (#79, issue #41) and 13e (#81, issue #10) merged

- **Frontier:** #76, #10 and #41, built in parallel. No directives, no answers on #56 or #57. #43's open question was already answered by the CPO (a refused CV still counts): nothing to build.
- **PR 7i repository link and takedown route (#80, frontend-engineer): merged after 1 rejection.** 53 tool calls, ~22 min over two rounds, ~189k subagent tokens.
  - A second dead link nobody had listed: the real series saves two gold files as one `a+b` path. The engineer's new test found it.
  - Rejected for: parsing in the view; a script printed in the lesson but not in the repo; layout numbers without a command; not saying that it reverses handoff decision 14; stale plan and header text.
  - CTO: three break-its fail as they should; the live /, /about and /eval show the links.
- **PR 13f lessons 03 and 07 (#79, ai-engineer): merged after 1 rejection.** 40 tool calls, ~18 min, ~233k tokens. Docs only.
  - Every number checked out. Nine review points were about statements, the worst in the lesson on pooling bias: "every ad was read" (a word pattern chose which ads were read).
  - CTO: ran both exercises; the results match the text. Both lessons are over 1,000 words by `wc -w`; accepted, for the CEO's edit pass.
- **PR 13e visit counter (#81, backend-engineer): merged after 1 rejection.** 72 tool calls, ~52 min, ~242k tokens.
  - The engineer pointed out that every counted load wakes the Neon app database, which the limits and the CV match share. So it ships **off** (`PAGE_LOADS`), and switching it on is a CEO question (#82).
  - Also rejected for: Android app referrers lost as `(unreadable)`; /about wording; claims stronger than the evidence.
  - CTO: read the runtime code line by line; six break-its fail as they should; 12 of 12 built-app tests in a clean worktree.
- **Not verified:** counting on Vercel, Neon's compute size and wake-up time, the new-issue form signed in, lesson 03's Docker lines.
- **Subagent tokens:** ~664k for the engineers (last totals reported); ~656k for six review subagents.
- **Lesson tags:** `lesson-03`, `-07`, `-7i` and `-13e` pushed; `--strict` ok, 52 tags.
- **Spend:** Anthropic $0; Voyage 0 by the factory.
- **What went wrong:** the CTO ran a break-it in the backend engineer's worktree while the engineer was still working there. The two edits overlapped and spoiled two of the engineer's results; nothing wrong was committed, and the engineer ran them again. The CTO's first break-its on 7i ran no tests at all (an unquoted variable in zsh); they were repeated before the merge.
- **Brief lessons:** the 13e brief didn't ask what a new write does to the free plan's hours; ask that of anything on every page. For lessons, a reviewer told to check every statement as well as every number found what tests can't.
- **Filed:** #82 (switch the counter on), #83 (lesson 06d's brackets).

## 2026-12-24 (build run, 02:20–03:50 UTC): PRs 11f (#85, issue #77), 5q (#86, issue #52) and 10o (#87, issue #8) merged

- **Frontier:** #77 and #52 in parallel, then #8 when it could start. No directives; no answers on #56, #57 or #82. Crawl 17 started at 03:17.
- **PR 11f boards without a hosted page (#85, backend-engineer): merged after 1 rejection.** ~209k tokens, ~36 min over two rounds, 3,911 requests to Ashby.
  - Measured first: 56 of 3,651 boards have a 404 page; 17 of them list 755 jobs (1.33%).
  - Rejected for two bugs the spec reviewer traced. The guard divided by every board, so checks that stopped early could make a 100% 404 rate look like 4%. And a new board with a 404 page was stored after one timeout.
  - The engineer caught a contradiction in the CTO's rules: "unknown = crawl as usual" would have brought a removed board's dead links back.
  - CTO: read the runtime code line by line; eight break-its fail as they should.
- **PR 5q old ads rank lower (#86, ai-engineer): merged after 1 rejection.** ~282k tokens, ~47 min, counting a stop for a missing key. Ported from the private archive as new commits only.
  - Top 5: 51 → 50 of 57; answers ≤180 days old 45 → 45 of 51; MRR 0.904 → 0.844. The CTO re-ran both and got the same.
  - Rejected for: a new example recording that called a US-only healthcare job "possible" for a London CV; "never removed", which isn't true at the cut to 20 cards; a public text that left out that the bar was changed after the result.
  - Added on the CTO's early read: the service reports its own rule, so the page doesn't describe a rule that isn't live yet.
- **PR 10o a place is not a gap (#87, ai-engineer): merged after 1 rejection.** ~290k tokens, ~32 min.
  - The reported line didn't reproduce in 26 chances; a sibling (a work permit the CV doesn't mention) did, 4 of 4.
  - Rejected for: a parser rule so wide that it moved real gaps; a changed verdict that wasn't reported; a wrong count of ads.
  - The new recording has lines that don't hold against the full ads, so it serves the replay test only. The public example is unchanged, and has some of the same faults (#89).
- **Not verified:** all of 11f and 5q on the server (deploy freeze, #57); a full crawl with the page checks; #8 with the real ad.
- **Subagent tokens:** ~780k for the engineers (last totals reported); ~677k for six review subagents.
- **Lesson tags:** `lesson-5q` pushed; `--strict` ok, 53 tags. 11f and 10o are untagged and link to `main`.
- **Spend:** Anthropic **$1.13** ($0.092 for the 5q recording that wasn't used, $1.035 for 10o; approved $0.30 and $1.20). Voyage 0 by the factory.
- **What went wrong:** the CTO's brief named the wrong key file, which cost 5q a stop. The approved one is in `docs/plan.md`, "How a key reaches a command". Recording in 5q, just before 10o changed the prompt, wasted $0.09.
- **Brief lessons:** record a replay once, in the last PR that changes its request. "Don't list X as missing" in a brief hid a fact from the reader: say where the fact goes. A reviewer asked to trace sequences of runs found both 11f bugs, which passing tests and a correct happy path didn't show.
- **Filed:** #88 (CI flake in a match timeout test), #89 (region-limited jobs called strong). #77 and #52 are now blocked by #57.

## 2026-12-24 (build run, 03:48–05:00 UTC): PR 10p (#92, issue #88) merged

- **Frontier:** #88 only. No directives; no answers on #56, #57 or #82. Crawl 17 was still running.
- **PR 10p match timeout test (#92, ai-engineer): merged after 1 rejection.** 24 tool calls, ~46 min (mostly runs on a slowed database), ~109k tokens. Test-only.
  - With 150 ms added to every query: old 0 of 3 runs pass, new 10 of 10. The CTO repeated one of each, with the same result.
  - The engineer found that the old test also passed with the profile deadline 1 ms early, and fixed that.
  - Rejected for text only: no lesson section, a false comment that was there before, and an incomplete list of similar waits.
  - CTO: three break-its fail as they should.
- **Not verified:** the original failure on a CI runner; it was reproduced only with the added delay.
- **Left alone:** three waits that count tries and last about 1 s in all (`prewarm.test.ts:35`, `search-embed-deadline.test.ts:119`, `page-loads.built.ts:82`). If one fails in CI, give it a real time limit too.
- **Subagent tokens:** ~109k for the engineer; ~152k for two review subagents, on a 28-line diff.
- **Spend:** Anthropic $0; Voyage 0 by the factory.
- **What went wrong:** the CTO's brief waived the lesson, against the project's rule, and that cost the second round.
- **Filed:** #91, a wait for the CPO's rulings on #83 and #89. Without it, runs counted both as buildable.

## 2026-12-24 (build run, 17:43–19:20 UTC): PR 1j (#95, issue #94) merged, first image published

- **Frontier:** #94 only (CEO decision, first priority). No directives; no answers on #56 or #82.
- **PR 1j image built on GitHub (#95, backend-engineer): merged after 1 rejection.** ~219k tokens (last total reported), 28 + 17 min, 14 workflow runs.
  - Smoke-tested through `compose.yaml` itself: migrate twice, health, the crawler's imports, SIGTERM with exit 0.
  - The new content check failed our own image first: test helpers were in it. The ignore file now drops them.
  - Rejected for: "not found" matched so loosely that a registry error could replace a published image; a README that could still build on the server after a failed pull; a way back that didn't cover the first deploy; two guards no test protected (the CTO's break-its).
  - The engineer rehearsed the first deploy and its way back on the runner.
  - CTO: read the 🔴 files line by line; five break-its on the final commit fail as they should; 3,645 tests pass.
- **After the merge:** the image was published (135 MB, SHA fccbb1d) and can be pulled without a login, so no `ceo-decision` was needed.
- **Not verified:** a pull on the server, its disk load, and the way back between two published SHAs.
- **Crawl 17:** ok, 03:17–06:17 UTC, 1.07M Voyage tokens. Two of the three days for #28.
- **Subagent tokens:** ~219k for the engineer; ~260k for two review subagents.
- **Spend:** Anthropic $0; Voyage 0 by the factory.
- **What went wrong:** the CTO's first GitHub comments failed on a shell quoting mistake, and that went unseen until the engineer reported 28 min later. The brief didn't say the server's folder isn't a git checkout, so the README's git steps can't run there; fixed in this docs PR.
- **Filed:** #96 (the watchdog hides why `docker info` fails; likely a PATH without `docker`).

## 2026-12-24 (build run, 19:08–19:45 UTC): PR 5af (#98, issue #96) merged

- **Frontier:** #96 only. No directives; no answers on #56, #57 or #82.
- **PR 5af the watchdog says why (#98, backend-engineer): merged after 1 rejection.** 17 + 7 min.
  - Rejected for: with a real Docker client and no daemon, the logged reason was `errors pretty printing info`, the generic line after the real error. The fake printed one tidy error, so 27 tests passed. Also two overstated README lines, an evidence detail and unmarked measurements in the lesson.
  - Both review subagents found it by reading docker/cli's source; the CTO confirmed it with client 28.0.1 and a socket that doesn't exist, without starting Docker.
  - CTO: nine break-its across the two rounds fail as they should; a real run on a bare PATH logs the real reason; 30 tests pass here, 3,659 in the engineer's full run, CI green.
- **Not verified:** the cause on the server (a hypothesis until the new copy is installed, #24), a real daemon, a real 20.10 client, a real busybox `timeout`.
- **Seen, left alone:** `printf | grep -q` in `missing_in` can rarely print "Broken pipe" on stderr (1 in 3,000 under load); the answer was never wrong.
- **Subagent tokens:** ~117k for the engineer (last total reported); ~156k for two review subagents.
- **Spend:** Anthropic $0; Voyage 0 by the factory.
- **Brief lesson:** when a fake stands in for a program's error output, ask for that output to be recorded from the real program first. It cost one command here.
- **Now:** nothing is buildable. #96 stays open, blocked by #57.

## 2026-12-25 (build run, 10:28–11:40 UTC): PRs 6e (#105), 5ag (#106) and 7j (#107) merged

- **Frontier:** #101 (an interrupted run's branch), #56 (CEO said yes), #104; #83 done by the CTO in this docs PR. No directives.
- **PR 6e a blind labelling page (#105, ai-engineer): merged after 1 rejection.** 13 + 8 min.
  - 27 cards, not 28: the issue's count had some cards twice, and the ranking has changed since.
  - Rejected for: counts per size in the PR, the lesson and the command's output, which would have told the grader where the cards came from; `--check` passed a third of an export.
  - CTO: 468 eval tests; a real round on the pilot; invented exports (part, full, one grade lost) exit 1, 0, 1.
- **PR 5ag place reads (#106, backend-engineer): merged after 1 rejection.** 16 + 15 min, from the saved wip.
  - Rejected for: the rules scored "You don't need to be based in Berlin" as the strongest kind of restriction, missed "Must be UK-based" and most exclusions, and hostile text could hold the CPU for 15.7 s past the deadline. Three guards had no test.
  - Its first hand check (20 of 20 right) was on the ads the rules were tuned on. A reviewer with 145 invented sentences found the rest.
  - CTO: 28 new sentences, 27 right; five break-its fail as they should; a real run of the service on the pilot (200, 401, 400; 150 jobs for Portugal, 181 with the flag).
- **PR 7j the search page retries once (#107, frontend-engineer): merged after 1 rejection.** 22 + 18 min.
  - The abuse boundary held from the start. Rejected for: a new stored row that `/about` and the spec didn't mention; retrying a "busy" refusal at once; a second paid reading when the cache write failed; an offer lost after Back.
  - CTO: 3,898 tests; eight of nine break-its fail (the ninth isn't blocking); a real run of the built app: three searches, two slots, one free retry.
  - Merged with 5ag it failed the typecheck, though both were green alone. The CTO fixed one test line on the branch.
- **#83:** lesson 06d's brackets were wrong (averages per question shown as card counts); fixed, with the plain shares recomputed.
- **Server:** the CTO chat deployed 821e428 during this run and closed #57. Crawl 18 ok (03:17–04:58 UTC, 268k Voyage tokens): three ok days, so #28 is closed.
- **Not verified:** 5ag on the server; how often the retry saves a real search; the labelling page in Safari or Firefox.
- **Subagent tokens:** engineers ~303k (5ag), ~182k (6e), ~232k (7j), last totals reported; six review subagents ~601k.
- **Spend:** Anthropic $0; Voyage 0 by the factory.
- **What went wrong:** the CTO's 6e brief asked for blindness on the page only, not in the PR and the lesson. The 5ag brief asked for a hand check but not on ads kept out of the tuning.
- **Brief lesson:** for rules that classify text, ask for a held-out sample and for negations from the start.
- **Filed:** #108 (CEO: grades), #109 (6f), #110 (deploy wait), #111 (crawl wait), #112 (CEO: watchdog as root).

## 2026-12-25 (build run, 11:25–15:00 UTC): PRs 11g (#114), 10q (#115), 10r (#120) and 5ah (#116) merged

- **Frontier:** #55, #102, #41; #103 opened when 10q merged and its engineer was free. No directives; no answers on #108 or #112.
- **PR 11g lesson 12 finished (#114, frontend-engineer): merged after 1 rejection.** 11 + 6 min.
  - Rejected for: it blamed 12-22's silence on alarm secrets missing after the repository moved, but the move came four hours after the outage ended.
  - Two merges had changed the lesson, so its tag needed an entry in `tags.json`: a second PR (#119) and ~15 min in which no other PR's CI could pass.
- **PR 10q the match knows where you live (#115, ai-engineer): merged after 1 rejection.** 43 + 37 min.
  - Rejected for: its guard against "Anywhere in France" deleted jobs people could take ("Anywhere in Iberia" for Portugal, "in Africa" for Nigeria); our own facts sentence told the model such jobs were open; one address could get 30 paid profile calls while a search failed; real skill gaps left the Gaps list.
  - CTO: 32 location cases of my own, all as expected; 42 of 42 break-its; 950 tests.
- **PR 10r the page's control (#120, frontend-engineer): merged after 1 rejection.** 24 + 30 min.
  - Rejected for: "Portugal" typed in full, then Enter, sent **Afghanistan**; Enter on an offer after a result started a second match; a tap on "Anywhere" past the open list did nothing. All 4,078 tests, 9 break-its and 196 browser runs were green. A reviewer driving the real page and reading the request body found it.
  - CTO: built it, ran the committed browser script in Chromium (no failure), four break-its.
- **PR 5ah slow searches (#116, backend-engineer): merged after 1 rejection.** 66 + 108 min.
  - The issue's cause (long `tsv` values in TOAST), written by the CTO chat, was wrong. The small columns are what moves out: 26% of chunk hashes, 22% of `countries`.
  - Rejected for: a scan of all `jobs` per location search (6 → 102 ms warm in one case), a row limit per step instead of per search, and claims about the server that only the stand-in supports.
  - CTO: 7,500 random comparisons of the final code against the old one, 0 differ; three break-its fail as they should.
- **Not verified:** anything on the live server (5ah and 5ag need the deploy, #110); a real match through the new control; a real phone, Safari, a screen reader.
- **Subagent tokens:** engineers ~340k (5ah), ~239k (10q), ~318k (10r), ~202k (11g), last totals reported; seven review subagents ~1,042k.
- **Spend:** Anthropic $2.06 (10q; cap raised from $2 to $3). Voyage ~550 tokens (45 counted, the rest estimated).
- **Brief lessons:** for a form, ask for the request body of every way to fill it in, typed in full included. For a guard that removes things, ask for the list of what it must keep. Doubting the issue's cause in the 5ah brief paid off: say which evidence contradicts it.
- **Filed:** #117 (wrong "Worldwide" tags on plain search), #118 (a crawl killed halfway), #121 (tied cards swap order; waits for #109).
