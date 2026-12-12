> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 04. Vector search with filters, and the query that returns 0 rows

> Code at tag [`lesson-04`](../../../../tree/lesson-04). Later fixes don't reach this tag; see `main`
> for the current code.

> **Needs real vectors for the quality numbers.** There is no Voyage key yet, so every vector number
> below comes from **stand-in vectors**: seeded random unit vectors with no meaning. They show what
> the query plans do and cost. They say nothing about how well anything ranks.

## The concept

Vector search finds the chunks whose embeddings are closest to the query's embedding. Comparing the
query with every chunk is an **exact scan**: always right, and its cost grows with the number of
chunks. An **HNSW index** is a graph that jumps towards close vectors and visits only a small part of
the table. It is approximate, and it has a trap.

A job search almost always has **filters**: remote, in the EU, senior, over some salary. HNSW finds
its nearest candidates first and applies the `WHERE` clause after. By default it collects 40
candidates (`hnsw.ef_search`). If none of the 40 is a remote design job open worldwide, the query
returns **0 rows**, even though such jobs exist. pgvector 0.8 added **iterative scans**:
`hnsw.iterative_scan = strict_order` keeps walking the graph until enough rows pass the filter.

The second idea: when a filter is selective, don't use HNSW at all. Count the chunks that pass. If
there are fewer than 5,000, compare the query with all of them exactly.

## What was built

- [`src/lib/rag/search.ts`](../../../../blob/lesson-04/src/lib/rag/search.ts): `vectorSide` runs one
  of two plans. `countCandidates` decides between them by counting candidates, but stops counting
  at 5,000 (`count(*)` over a `limit`ed subquery), so a broad filter costs no more to count than a
  narrow one.
- [`src/lib/rag/filters.ts`](../../../../blob/lesson-04/src/lib/rag/filters.ts): the filters, checked
  by zod, sent to Postgres only as bound parameters.
- [`src/lib/normalise/regions.ts`](../../../../blob/lesson-04/src/lib/normalise/regions.ts): one
  table read both ways. A filter for EU also matches every EU member country, because a job in
  "Barcelona" is tagged `ES`, not `EU`. A filter for Portugal also matches a job tagged only "EU",
  because "Remote - EU" includes Portugal.
- [`scripts/search-bench.ts`](../../../../blob/lesson-04/scripts/search-bench.ts): the measurements below.
- PR: #17

The settings live inside a transaction, as `SET LOCAL` (`set_config(…, true)`). The production
database may sit behind a transaction pooler, where a plain `SET` would leak into whichever request
borrows the connection next.

## What was measured

**Fixture corpus, 1,561 chunks, stand-in vectors, measured.** Filter: remote, worldwide, design
(14 chunks, 0.9%). HNSW forced, 20 random query vectors:

| Plan | Mean rows returned (of 14) |
|---|---|
| HNSW, defaults (no iterative scan, `ef_search` 40) | **0.15** |
| HNSW, `strict_order` | 14 |
| Exact scan | 14 |

**Pilot size, 33,625 chunks, stand-in vectors, measured** with `pnpm search:bench --scratch`
(a scratch copy of the local database; 50 random query vectors; top 200 wanted):

| Filter | Chunks passing | Exact scan p50 / p95 | HNSW `strict_order` p50 / p95 | HNSW rows shared with exact |
|---|---|---|---|---|
| remote, EU, salary ≥ €120k | 311 | 5.6 / 9.5 ms | 95.1 / 121.9 ms | 95.2% |
| function = engineering | 8,866 | 19.2 / 22.3 ms | 24.1 / 34.8 ms | 33.1% |
| none | 33,625 | 61.8 / 72.5 ms | 9.8 / 12.6 ms | 34.2% |

`search()` picks the exact scan for the first filter and HNSW for the other two.

**What lost, measured:** HNSW with pgvector's default scan caps on the 311-chunk filter returned
about 184 of 200 rows, short on all 50 queries. Raising `hnsw.max_scan_tuples` alone (20,000 →
100,000) changed nothing; raising `hnsw.scan_mem_multiplier` alone (1 → 4) changed nothing; both
together returned 200 every time, at ~90 ms p50. The HNSW path now sets both. That costs nothing
with a broad filter, where the scan has its 200 rows long before either cap.

Read the "rows shared" column carefully. Random 512-dimension vectors have no clusters, which is
the worst case for a graph index: HNSW finds only a third of the true top 200. Real embeddings
cluster. This number must be measured again on real vectors before anyone trusts or blames HNSW.

## Pitfalls

- **The setting that was ignored.** The first benchmark said HNSW returned 100% of the exact rows on
  the selective filter in 3.6 ms. That was too good. postgres.js prepares statements, both plans
  sent the same SQL text, and after five runs Postgres cached one generic plan and reused it whatever
  the `enable_*` settings said. The "exact" and "HNSW" runs were sometimes the same plan. The fix:
  each plan has its own statement text, and `plan_cache_mode = force_custom_plan` is set in the
  transaction.
- **The cap that wasn't the cap.** Raising `max_scan_tuples` alone did nothing. The scan was also
  running out of memory (`scan_mem_multiplier` × `work_mem`), and it stops silently, at whichever
  limit comes first.
- **Count before you choose.** The first count of chunks passing a filter took 126 ms on a freshly
  copied table, because a bulk copy leaves the GIN indexes' pending lists full. After `VACUUM` the
  same count took 5–8 ms. A production table is vacuumed by autovacuum; a freshly loaded benchmark
  table is not.
- **Some filters live on another table.** Employment type and company are on `jobs`, not `chunks`.
  Employment type is read through a subquery on the primary key per candidate. Company is turned
  into its job ids once and matched on `chunks.job_id`. Measured against a copied column on
  `chunks`: employment type costs +11 ms p50 on the HNSW path and +8 ms on the exact path; company
  costs +1 ms. Small next to a Voyage call, so no migration for now.

## Try it

Watch a filtered HNSW query return almost nothing. No keys. It runs in a throwaway test database.

```sh
docker compose up -d db
pnpm vitest run src/lib/rag/search.test.ts -t "strict_order"
```

Open `src/lib/rag/search.test.ts` and find the test "without strict_order, the same forced HNSW
query loses rows". It sets only `enable_sort = off`, which forces the HNSW index, and leaves
`hnsw.iterative_scan` at its default. Print `rows.length` and `candidates` in it and run it again.
Then change `ef_search` with one more `set_config('hnsw.ef_search', '400', true)` and look at how
many rows come back. Ask yourself: how big would `ef_search` have to be to make a 0.9% filter safe,
and what would that do to queries with no filter?
