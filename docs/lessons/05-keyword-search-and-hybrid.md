> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 05. Keyword search and hybrid: RRF, and why Postgres needs help without IDF

> Code at tag [`lesson-05`](../../../../tree/lesson-05). Later fixes don't reach this tag; see `main`
> for the current code.

> **Needs real vectors for the hybrid numbers.** There is no Voyage key yet. Everything about text
> search below is measured on real tables. The hybrid comparison (does fusing two lists beat the
> vector list alone?) needs real embeddings and the eval of PR 6, so it is not here.

## The concept

Vector search matches meaning. It is weak on exact terms it has rarely seen: a language called
"Zig", a qualification called "NEBOSH", a company name. **Keyword search** matches the words
themselves. Postgres has it built in: each chunk has a `tsvector` (its words, stemmed), a query
becomes a `tsquery`, and `ts_rank_cd` scores the matches.

Two problems, and one fix for each.

**No IDF.** Search engines usually weigh a word by how rare it is (*inverse document frequency*).
Postgres does not: "experience" counts as much as "OCaml". So a word found in more than 10% of all
chunks (`MAX_DF = 0.1`) is dropped from the query. The *document frequency* of each word is
precomputed into `term_stats` after every crawl, so a query reads it with one index lookup per word.

**Two scores that can't be added.** A cosine distance and a `ts_rank_cd` score are on different
scales. **Reciprocal Rank Fusion** (RRF) ignores the scores and uses only each chunk's rank in each
list: `score = Σ 1 / (60 + rank)`. A chunk that both searches rank well beats one that only one search
ranks first.

## What was built

- [`src/lib/rag/search.ts`](../../../../blob/lesson-05/src/lib/rag/search.ts): `queryTerms` (the
  query's stemmed words with their document frequency, split by `MAX_DF`) and the text side: an OR of
  the kept words, top 200 chunks by `ts_rank_cd`.
- [`src/lib/rag/fuse.ts`](../../../../blob/lesson-05/src/lib/rag/fuse.ts): RRF with k = 60, ported
  unchanged from the earlier project (vagas).
- [`src/lib/rag/term-stats.ts`](../../../../blob/lesson-05/src/lib/rag/term-stats.ts): the
  precomputed document frequencies (PR 4b).
- [`src/lib/rag/query-cache.ts`](../../../../blob/lesson-05/src/lib/rag/query-cache.ts): a query's
  embedding is stored once, so a repeated query costs no Voyage call.
- PR: #17

Text search is also the **degraded mode**. With no embedder, or one that fails, a hybrid search runs
on the text list alone, and the result says so (`mode.degraded`).

## What was measured

**Exact-term needles, fixture corpus, text mode, no keys, measured** by
`pnpm vitest run src/lib/rag/search.test.ts -t "exact-term"`. Each needle is a term that appears in
only its answers:

| Needle | Query | Answers | Their ranks |
|---|---|---|---|
| E1 | OCaml | 2 | 1, 2 |
| E2 | Zig | 1 | 1 |
| E3 | COBOL mainframe | 1 | 1 |
| E4 | NEBOSH | 2 | 1, 2 |
| E5 | HL7 FHIR | 2 | 1, 2 |
| E6 | SOC 2 | 3 | 1, 2, 3 |
| E7 | Thistlecove | 7 | 1–7 |

**`MAX_DF` on the fixtures, text mode, measured** with `pnpm search "<query>" --mode text`, then the
same with `MAX_DF = 1` (nothing dropped):

| Query | Dropped at 0.1 | Answer's rank, 0.1 → 1 | Cards, 0.1 → 1 |
|---|---|---|---|
| experience with OCaml | experi (12.9%) | 1 and 2 → 1 and 2 | 2 → 132 |
| Zig storage engine | engin (36.7%) | 1 → 1 | 19 → 44 |
| SOC 2 audit | nothing | same | same |

A tie for the top answer. In text mode the rare word still dominates the score, so the right job
stays first. What changes is everything after it: with "experience" kept, 130 unrelated jobs join
the list. Alone, that costs a scroll. In hybrid it costs more: RRF gives those 130 jobs credit, and
a job that is mediocre in both lists can climb above one the vector list ranked first. The earlier
project measured exactly that (vagas, 20 questions): with a plain OR query, hybrid recall@5 fell from
88% (vectors alone) to 81%; with `MAX_DF`, it rose to 92%. That is its number, not this project's.
PR 6 measures it here.

**Speed on the pilot (4,191 real jobs, 33,625 chunks), text mode, measured** with
`pnpm search:bench --text` over 50 queries written for the benchmark: `search()` p50 6.6 ms,
p95 22.6 ms; the text query alone p50 4.6 ms, p95 20.5 ms. No query returned 0 results. A filtered
text query (remote, EU, salary ≥ €120k) ran in 1.6 ms: a bitmap AND of the `tsv` index and the
salary index.

## Pitfalls

- **When every word is common.** The earlier project dropped every word over `MAX_DF`, and a query
  with none left matched nothing. In a job corpus "engineer" is in 37–40% of chunks, so a search for
  "engineer" would find no job. Here, when every word is over the limit, all are kept and the result
  says so (`terms.allCommon`).
- **A number measured over the wrong population** (PR 5d). Document frequency is counted over the
  whole corpus; a filtered search runs inside a much smaller set. The fixture eval's F01, "senior
  software engineer" with filters that pass exactly two jobs, both right, returned **nothing**:
  "senior" (13.6% of all chunks) and "engineer" (36.7%) were dropped, and "software" (9.99%), the only
  word kept, is in neither ad. Within those two jobs the common words were the ones that mattered.
  The fix keeps the rule and adds a second pass: in text mode, when the filters pass at most 50 jobs
  and the kept words found fewer of them, the dropped words are searched too, ranked after everything
  the first pass found, and the result says so (`terms.retried`). Fifty is one page at most, so the
  common words can only add jobs the visitor's own filters chose. Keeping every word whenever a
  filter leaves under 5,000 chunks was measured too: on the pilot it changed 15 of the 31 filtered
  benchmark queries (filters of 400–500 jobs included) and raised text-mode p95 from ~28 to ~42 ms;
  the second pass changes 1 of the 31 and leaves p95 where it was.
- **Stemming happens twice, once.** The query's words go through the same `english` stemmer as the
  chunks ("experience" → `experi`), then into `to_tsquery('simple', …)`, which only lowercases. Stemming
  a stem again would miss.
- **Words are quoted.** Each word reaches the `tsquery` through `quote_literal`. Without that, a query
  containing `|` or `!` would be read as tsquery operators.
- **One-letter or numeric words.** "SOC 2" keeps `2` (4.9% of chunks). It matches any chunk with a
  "2" in it. Harmless here; worth watching on real ads.
- **Showing the word as typed cost a JIT compile (PR 5e).** The panel shows stems ("engin"), so each
  term now also carries the words that gave it ("engineers", "engineering"). Postgres' `ts_debug`
  gives that mapping directly but cost ~0.6 ms a search; splitting the query with `ts_parse` and
  stemming each token alone cost ~0.05 ms, and needs one extra rule for hyphenated words, which the
  parser emits whole and then in parts. The first version of that rule used a correlated
  `not exists`, and the terms stage went from 0.5 ms to **163 ms**. Nothing was slow to run:
  `EXPLAIN ANALYZE` showed a 0.2 ms execution and 277 ms of JIT compilation. The planner guesses
  1,000 rows for any set-returning function (`ts_parse`, `unnest`), the correlated subquery
  multiplied that guess to an estimated cost of 2.5 million, and anything over `jit_above_cost`
  (100,000) gets compiled. The same logic as a window function (`bool_or(...) over (partition by
  lex)`) is estimated at 7,000 and runs in 0.2 ms. Look at the plan's cost line, not only its
  timings: a query over a 10-word input can be priced as if it read a big table.

## Try it

Watch what `MAX_DF` removes, on the fixture corpus. No keys.

```sh
docker compose up -d db
# a fresh, empty database: dev:setup refuses one that holds a crawl
pnpm dev:setup
pnpm search "experience with OCaml" --mode text
# in src/lib/rag/search.ts set MAX_DF = 1, then:
pnpm search "experience with OCaml" --mode text
```

Compare the "terms kept" line and the count of cards. Then try your own query with one rare word and
two common ones. Which common words would you have dropped by hand? Does 10% drop the same ones?
