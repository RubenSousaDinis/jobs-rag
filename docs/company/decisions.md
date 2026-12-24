# Decisions

Newest first. One entry per decision that someone could later disagree with.

When a leader disagreed and the CEO decided otherwise, the Dissent column names who, what they
proposed and the evidence. Reopen a decision only with new evidence.

| Date | Decision | Who | Why | Rejected alternative | Dissent |
|---|---|---|---|---|---|
| 2026-12-24 | Takedown requests come through GitHub issues, and the site links the repository (#76). No takedown email address at launch (#20). Replaces the 2026-12-22 row below | CEO | People learning RAG are the first audience and no page linked the repository; `/about` told employers to write to an address that didn't exist. Known cost: requests are public and need a GitHub account | Launching with no route at all; a dedicated mailbox | — |
| 2026-12-22 | Launch without a takedown address; `/about` stays as it is (#20). PRD 003's criterion "a real takedown contact" is waived | CEO | The CEO's call; no reason was recorded | A dedicated public mailbox | CTO: `/about` tells an employer to "write to the address below" and the box below says there is none yet (measured on the live page, 12-23). Since the repo is public, its issues page could be the contact at $0 |
| 2026-12-21 | The goal is **a public learning resource first and a tool useful to anyone job-hunting**; the owner's own job applications are no longer a goal or an audience, and every doc says so (directive #217). Launch date 01-15 unchanged; 01-26 stays only as the CPO's launch-review date | CEO | "The main reason is for learning"; the project should work for others too | Keep the personal goal in the docs, or keep it private only | None. The CTO notes that older commits still carry the old lines: whether the public-repo cutover scrubs them from history is decided at the cutover (#201) |
| 2026-12-20 | Going public means a **new public repo** built from this one's history with self-hosted-server details filtered out (`git filter-repo`). Development moves there from the cutover; this repo stays private as the archive with every issue and PR (#199) | CEO, on the CTO's proposal | Rewriting history here wouldn't remove the server text from 20+ issues, 24+ PRs and GitHub's PR refs (only GitHub Support can purge those). A fresh repo is clean in about an hour | Rewrite this repo in place, edit the issues and PRs, ask Support to purge: days of work, and something is likely missed | |
| 2026-12-19 | Search shows each ad's age (label past 90 days), ranks ads older than 180 days lower in Most relevant (not removed), adds a Newest sort that reorders the same relevant set, and the header names the crawl date (PRD 008) | CEO, on the CPO's proposal | 12% of ads are older than 180 days (spec Q7) and the top results showed year-old ads under "today's open jobs" | Rank-down only (hides why); rely on the "posted within" chip (nothing tells users their results are old); Newest over the whole corpus (fresh but off-topic jobs) | — |
| 2026-12-18 | Spec §11 reopened for one thing: a server-side daily count of page loads by path and by referrer host, with no IP, no hash of it, no cookie and no client script (#148) | CEO, on the CMO's proposal | Without visits we can't tell "nobody came" from "came and didn't search", or which launch channel worked | Vercel Web Analytics (adds a client script); no visit count at all | — |
| 2026-12-17 | The first real eval row uses a slim gold set: 15 of the 31 questions, judged on the top 5 of the deployed mode (hybrid) only (~150 judgements, ~45 min of the CEO, CTO to confirm). Variant comparisons wait; a model-labelled extension with a human-checked sample of 100 is decided after this round | CEO, on the CPO's proposal | 650 judgements (~3 h) is more than the CEO can give now; nothing on the critical path waits on 6b since the embed run started 12-15; a real human-labelled row on `/eval` is what the positioning needs | The full 650; no real row before launch; model labels without a human check | — |
| 2026-12-15 | CV upload: PDF only, read into the CV box in the browser with PDF.js, never sent; ranked 6 of 8 before launch (#91) | Rúben (CTO's proposal); rank by the CPO | Copying from a PDF is hard on a phone; ~1 day, $0, no change to the route, limits or privacy | DOCX (a second library, few users); server-side parsing (the file would leave the browser) | — |
| 2026-12-15 | PR 10b's experiment A (one block per sentence, the page marks the cited sentence) ships before launch; B (`CV:`/`Job:` pairs) ships with it, if a combined run on the 5 synthetic CVs keeps every citation and section | CPO | A: cited text 112–131 chars instead of 673–927 (M), +$0.01 a match; a checkable quote is the differentiator (`docs/product/vision.md`). B: 30 of 30 lines labelled (M), same prompt and parser. PRD 005 | Leave both for after launch; A alone | — |
| 2026-12-15 | Add an example match anyone can see, refreshed daily on the real corpus with a synthetic CV (PRD 006), before launch | CPO, pending the CEO's veto | The match allows 30 a day in total (M, `rules.ts`); launch visitors would mostly meet "used up" | A fixed example on invented jobs (kept as the fallback); raising the caps | — |
| 2026-12-15 | Success for launch is 300 searchers in 10 days (sum of daily distinct rate-limit keys), with freshness, completeness, eval and spend guardrails | CPO | It counts with data we already keep, adds no tracking (spec §11) | Visitor analytics (a third-party script, against §11) | — |
| 2026-12-14 | `max_tokens` for the CV answer stays at 8,000 | CTO | 12 real answers (largest 2,356 out) are too few to cut at 1.7× the largest; 4,000 gains about 4 matches a day under the $2 day | 4,000 now (PR 10b's recommendation); a token-count call before reserving | — |
| 2026-12-14 | The factory runs on the `software-factory` plugin (v0.3.0); CPO and CMO join; the repo's own agents are deleted | Rúben | Fable reached its weekly cap in 2 days; one leader session used 218M context tokens | Keep `.claude/agents/` on Fable | — |
| 2026-12-15 | The full crawl (11c) starts now and is not gated on PR 6b's common-word decision | CEO, on the CTO's proposal | The common-word rule is query-time ranking; it changes no chunk, so nothing embedded is wasted. Starting on 12-15 instead of by 01-04 buys ~2 weeks against a failed 5–7-day run | Wait for 6b as the plan said | — |
| 2026-12-15 | The real eval snapshot is the pilot as is (179 boards, 4,190 jobs), not ~300 boards; base runs pool top-10, variant runs top-5 (650 judgements) | CTO | No new Voyage spend; the pool's 754 judgements were ~3–4 h of the CEO's time | ~300 boards; top-10 for every run | — |
| 2026-12-15 | Full corpus: text-only crawl first, then one `pnpm embed` run capped at 90 M tokens (`VOYAGE_TOKEN_CEILING` 135 M on the machine) | CTO | Every job is findable by words within an hour; the ~5-day embed resumes from stored vectors after any restart | `pnpm crawl --max-tokens` doing both, holding the lock for days | — |

## Before the plugin: Rúben's decisions of 2026-12-12 and the CTO's that followed

Moved here from `docs/spec.md` §0 on 2026-12-14, unchanged; its history before that date is in
`git log -p docs/spec.md`. "§N" below means a section of `docs/spec.md`.


1. **Ashby:** tell, don't ask. Build privately, and about a week before launch Rúben sends Ashby a short
   note himself. Launch unless they object. Name and code stay ATS-neutral.
2. **Corpus:** index every listed job, with a derived `function` filter.
3. **Hosting and spend:** everything must be **free**: Vercel Hobby, Neon Free, Voyage's free tokens,
   and Claude only from Rúben's included API credits. No paid plans, nothing that needs a card upgrade.
   LLM cap: $40/month for the live app.
4. **Lessons:** launch with lessons 01–07 final and 08–12 as drafts, edited in the 01-16 → 01-25 buffer.
5. **The team:** a software factory of agents ships this (`docs/factory.md`). The CTO merges every PR,
   🔴 included, when the evidence holds, and rejects any PR that doesn't prove it works.
6. **Database fallback:** if the measured corpus can't fit Neon Free's 1 GB, the production database
   may run as a self-hosted Postgres on hardware Rúben owns, instead of a paid plan. Where it runs and
   how to reach it never enters this repository: connection details live only in environment variables
   and CI secrets.
7. **Voyage stays on the free tier, with no payment method on the account (2026-12-12).** That
   tier's rate limit sets the pace of every embedding run: about 3 requests and 10,000 tokens a
   minute (vagas' measurement; Voyage's page gives no figure for this tier, so PR 4c measures it
   first). At that pace the pilot takes ~10 hours and the full corpus ~7 days of continuous
   running **(E)**.
   - **Superseded 2026-12-16:** Rúben added a payment method (CEO, in chat). The account is at
     Usage tier 1: 2,000 RPM and 8M TPM for `voyage-4` (Voyage dashboard, 2026-12-16). Voyage's
     docs: "Even with a payment method entered, the free tokens ... will still apply"; the first
     200M `voyage-4` tokens are free, billing starts after. Rule now: free tokens only, stop and
     escalate before 150M (14.58M used on 12-16 per the dashboard). Embedding runs are paced at
     300 RPM / 1M TPM, an eighth of the limit. Live search no longer risks the 3 RPM ceiling.
8. **The app runs on Vercel (2026-12-12).** With decision 6 the app and the corpus database are in
   different places. §14 has the design that connects them; that design is the CTO's.

### Open conflict, for the CTO to resolve at the PR 4 review: storage vs "free" + "every job"

Neon Free is **1 GB per project (D, neon.com/pricing, 2026-12-08)**, and going over blocks writes.
§14 estimates the full corpus at **~1.6–2 GB (E)**. Options to measure on the pilot, cheapest first:
- 256-dim `halfvec` (voyage-4 supports smaller output dimensions); check recall on the eval;
- full chunking only for the functions that matter (engineering, product, data, design); one vector per
  job (title + summary) for the rest. Every job is still searchable;
- store descriptions once (no duplicated text in chunks), with chunks as offsets.
Pick by measured recall and size, and record the decision in this section.

**Decided (CTO, 2026-12-12): the full corpus goes to the self-hosted fallback of decision 6.
The app stays on Vercel (decision 8) and reaches that database through a search service (§14).**

- **Measured on the pilot (M)**, 200 boards, after PR 3: 4,191 jobs at 179 boards, 33,625 chunks.
  Chunks per job: mean 8.0, median 8, p90 11, max 22 (the first sizing below assumed about 4.3).
  Chunk text: median 627 characters, 12.9% under 200. `chunks` is 89 MB in total (heap 44 MB, the
  `tsv` GIN index 12 MB, the two b-tree indexes 9 MB); `jobs` is 3.7 MB. About 22 MB per 1,000 jobs.
- **Vectors, measured with stand-ins (M):** 33,625 random `halfvec` rows in a scratch database,
  because there is no Voyage key yet. An HNSW index's size follows the row count, the dimension and
  `m`, not the values, so this is close; PR 4c confirms it with real vectors.

  | Dimensions | Vector heap | HNSW index | Per 1,000 jobs |
  |---|---|---|---|
  | 512 | 38.0 MB | 43.8 MB | 19.5 MB |
  | 256 | 19.0 MB | 26.7 MB | 10.9 MB |

- **Extrapolated (E)** to every board (about 3,560, ~75,000 jobs, ~600,000 chunks):

  | Layout | Text side | Vectors + HNSW | Total | Jobs that fit in 1 GB |
  |---|---|---|---|---|
  | 512-dim `halfvec` (§4 as built) | ~1.65 GB | ~1.45 GB | **~3.1 GB** | ~24,000 (a third) |
  | 256-dim `halfvec` | ~1.65 GB | ~0.8 GB | ~2.5 GB | ~30,000 |

- **Why the fallback:** the text side alone is over 1 GB, so no vector layout brings "every job"
  (decision 2) under Neon Free. Decision 3 rules out a paid plan; decision 6 allows the fallback.
- **Dimensions stay at 512.** Halving them saves 0.65 GB of 3.1 GB and no longer decides where the
  data lives. The eval (PR 6) may still compare 256 against 512 for recall.
- **What the fallback needs (E):** about 3–4 GB of memory for Postgres (the HNSW index, ~1.3 GB,
  should stay cached) and ~10 GB of disk. Parallel index builds in Docker need a larger `shm_size`
  than the default 64 MB (M: the build failed until workers were set to 0).
- **If the fallback can't be used:** Neon Free with about a third of the boards, chosen by a fixed
  rule (for example the first by `md5(slug)`), and the site says so.
- Chunks per job are double the first estimate because a chunk never crosses a heading. Merging
  small sibling sections is measured in PR 4b and decided before the first real embedding run,
  because it changes every chunk hash.

The first sizing, kept for the record:

- First sizing, by arithmetic **(E)**: at the upper estimate of 285k chunks, going from 512 to 256
  dimensions only takes vectors + HNSW from ~0.7 GB to ~0.35 GB. The text side (~0.9 GB: chunk text,
  the stored `tsvector`, its GIN index) is the larger half, so the dimension alone can't reach 1 GB.
  Fitting Neon Free needs a text-side squeeze too, or fewer fully chunked jobs.
- Decision 6 adds a fourth option: keep the §4 layout and move the full corpus to the self-hosted
  fallback. It has its own costs to weigh (how the hosted app reaches the database, uptime, memory),
  so it is not the default.
- What decides it: PRs 3 and 4 report `pg_total_relation_size` per table and index, per 1,000 jobs,
  on the pilot. The eval of PR 6 gives recall for 256 vs 512 dimensions. The CTO picks at the PR 4
  review and confirms after the first eval rows.
- Until then every environment is the local Docker Postgres. The code stays plain Postgres, so the
  production target is one `DATABASE_URL`. No Neon project is created before the decision.

## 2026-12-22: the public repo is a new repo with filtered history (#199, #217)

- `jobs-rag` is new: main's history rewritten with `git filter-repo` (server paths, alias and script names, the
  owner's job-application lines, and a photo app's name removed; the personal author e-mail mailmapped to a GitHub
  noreply). Final tree identical to the old main. The old repo is private `jobs-rag-archive`: old PRs and closed
  issues live there. The 25 open issues were transferred and renumbered (map in `docs/company/state/cto.md`).


## 2026-12-24: GitHub builds the service's image; the server only downloads it (#94, PR #95)

- Decided by the CEO in the CTO chat, after a second uncached build on the server took Docker down (search was off for 5 h 11 min).
- The image is public on GitHub's container registry, tagged by commit SHA. A published SHA is never replaced.
- Not chosen: building on the Mac and copying the image over (a manual step, on a Mac that Docker slows down).
- Known limit: a pull still writes an estimated 280-300 MB, against 590 MB for a full build. Watch the disk load on the first one.
