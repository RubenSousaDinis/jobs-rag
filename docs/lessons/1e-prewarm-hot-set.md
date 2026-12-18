> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 1e. Warm the whole hot set, not just the indexes

> Code at tag [`lesson-1e`](../../../../tree/lesson-1e). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Lesson 1d warmed the two search indexes. The next stage log (PR 5i) showed that wasn't enough. A
first search on the server spent 186 ms in `terms`, 741 ms in `candidates`, 2,133 ms in `text` and
713+ ms in `details`; the same query repeated took 2, 21, 54 and 11 ms. Every stage was waiting on
random disk reads, not only the vector search. A search reads more than its indexes: the chunk
rows (the heap), the `jobs` rows, the term statistics, and the chunk text, which Postgres keeps
out of line in a TOAST relation.

The fix is the same idea at a wider scope: read *everything* a search touches, sequentially, once.
Two new problems come with it. First, it may not all fit. `shared_buffers` is a fixed size, and
reading past it evicts what you just loaded. So the warm-up compares the total with
`shared_buffers` and loads in priority order, stopping at the limit. Second, a hard-coded list goes
stale when someone adds an index. So the list comes from the catalog (`pg_class`, `pg_index`): the
tables are named, and their indexes are found.

The chunk text is too large to sit in buffers next to the rest. `pg_prewarm` has a second mode,
`'read'`, that reads a relation into the operating system's page cache instead. A later read still
goes through Postgres, but it is a memory copy, not a disk seek.

## What was built

- [`src/service/prewarm.ts`](../../../../blob/lesson-1e/src/service/prewarm.ts): `planPrewarm`, a
  pure function that orders relations by tier (HNSW, full-text, jobs, term statistics, chunk heap,
  other indexes) and cuts at the budget; `prewarmSearchRelations`, which reads the catalog, loads
  the plan one relation per transaction, then reads the TOAST relation best-effort; one summary log
  line.
- [`src/service/prewarm-plan.test.ts`](../../../../blob/lesson-1e/src/service/prewarm-plan.test.ts)
  and [`prewarm.test.ts`](../../../../blob/lesson-1e/src/service/prewarm.test.ts): the plan, and the
  real thing against a throwaway database.
- PR: see the 1e row in `docs/plan.md`.

## What was measured

Local Docker database (SSD), 33,604 chunks, 4,190 jobs. `pnpm service`, the boot log line.

| Variant | Buffers loaded | Skipped | Chunk text (OS cache) | Time | Measured / estimated |
|---|---|---|---|---|---|
| 128 MB `shared_buffers`, cold | 15,817 pages (123.6 MB) | 7 chunk indexes (1,772 pages) | 6,379 pages (49.8 MB) | 2,172 ms | measured |
| same, second boot | 15,817 pages | same 7 | 6,379 pages | 142 ms | measured |
| 512 MB `shared_buffers` | 17,589 pages (137.4 MB) | none | 6,379 pages | 882 ms | measured |
| Lost: PR 1d (two indexes only) | 7,173 pages (56 MB) | n/a | 0 | n/a | measured (sizes above) |

The server numbers (first search vs repeat after this change) are not measured yet.

## Pitfalls

- **Stop, don't pack.** When the budget runs out the warm-up stops, even if a small index later in
  the list would fit. A later relation must never take buffers from an earlier, hotter one.
- **Empty heaps are 0 pages, indexes are not.** An empty table has no pages, but its index has a
  metapage. Tests that compute a budget "just big enough" must count that.
- **Locks.** `pg_prewarm` takes a share lock on each relation. One transaction for the whole
  warm-up would hold every lock until the end; one per relation releases each as soon as it is read.
  Even `pg_relation_size` waits on a lock, so the inventory runs without the request timeout too.
- **Two Postgres servers, one data directory.** Not from the code: while measuring this, a second
  container was started on the same Docker volume as a running one. Inside containers both
  postmasters are PID 1, so Postgres' lock file check passes, and both write. Never mount a live
  data volume twice.

## Exercise

Lower `shared_buffers` to 64 MB in `docker-compose.yml`, boot the service, and read the log line:
which tier is cut first? Then add an index on `chunks (model)` and boot again without changing any
code: does the log line name it?
