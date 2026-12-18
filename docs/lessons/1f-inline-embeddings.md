> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 1f. TOAST: the part of the table nobody warmed

> Code at tag [`lesson-1f`](../../../../tree/lesson-1f). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Postgres stores a row in an 8 KB page, and tries to keep each row under about 2 KB. When a row is
bigger, the *toaster* compresses its large values or moves them out of line into a second table,
the row's **TOAST** relation, and leaves a pointer behind. Reading such a value means following the
pointer: on spinning disks, one random read of ~10 ms.

Each column has a **storage** setting that tells the toaster what it may do: `plain` (never
compress, never move), `main` (compress, move out only as a last resort), `extended` (compress, then
move) and `external` (move, never compress). pgvector's `halfvec` defaults to `external`.

Our chunk rows are about 2 KB: a 1 KB embedding, an ~850 B `tsvector`, ~600 B of text. Warming the
heap and every index (lesson 1d) still left new searches stuck for seconds on the server. The reason: a
search reads values the toaster had moved out, and the TOAST relation was never warm.

## What was built

- [`drizzle/0003_chunks_embedding_inline.sql`](../../../../blob/lesson-1f/drizzle/0003_chunks_embedding_inline.sql):
  `embedding` becomes `plain`, `tsv` becomes `main`, for rows written from now on.
- [`src/lib/db/chunk-storage.ts`](../../../../blob/lesson-1f/src/lib/db/chunk-storage.ts): the
  layout (share of values out of line), a checksum of every embedding, and the rewrite.
- A one-off `VACUUM FULL` to move existing rows was written and measured here, then dropped: PR 1g
  ships this migration together with the 256-d one, whose type change rewrites the table anyway
  (lesson 1g).
- [`scripts/toast-bench.ts`](../../../../blob/lesson-1f/scripts/toast-bench.ts): `pnpm toast:bench`,
  TOAST blocks read per search.

## What was measured

A 487,032-row stand-in (the fixture corpus copied 312 times, random vectors, all of production's
indexes), Postgres 17 with 2 GB of shared buffers, heap and indexes prewarmed, the TOAST relation
evicted before each statement: the server's state. The number is TOAST pages read per search
(`pg_statio_all_tables.toast_blks_read`, measured), each a random read on the server.

| Variant | Vector side | Text side (4 queries) | Heap | TOAST |
|---|---|---|---|---|
| Default (`external`, `extended`) | 138–149 | 0 / 484 / 525 / 958 | 756 MB | 553 MB |
| Lost: embedding `plain` only | 59–73 | 786 / 1,086 / 952 / 1,614 | 888 MB | 480 MB |
| Chosen: embedding `plain`, tsv `main` | 139–156 | 127 / 201 / 202 / 202 | 1,128 MB | 317 MB |

`EXPLAIN (VERBOSE)` shows why the vector side reads the embedding at all: the HNSW scan's output
computes `embedding <=> q` for every row it returns, so each of the 200 rows detoasts its vector.
`EXPLAIN ANALYZE` alone hid the second cost: it never sends its rows, so it never reads the `text`
it selected. Fetching the rows for real did, and that is where the chosen variant's remaining reads
come from: once embedding and tsv stay in the row, the text is what the toaster moves out (72% of
rows), and every search returns 200 texts per side.

Embedding `plain` alone lost: the embedding pushed the tsv out instead (28% → 71% of rows), and the
text side reads a tsv per candidate, up to 2,000 of them, several times each.

The chosen variant ranks with no TOAST reads at all, but it is not the whole fix. Its heap grew 49%:
at production's size the read path (heap, HNSW, GIN, the other indexes, jobs, term_stats) comes to
about 2.24 GB (estimated from the 1,806 MB the server warms today), over the 1.8 GB that fits. At
256 dimensions the HNSW index measured 386 MB against 634 MB and each embedding 520 B against
1,032 B, which would bring it to about 1.78 GB (estimated).

The rewrite (`VACUUM FULL` of the stand-in) took 6 to 6.6 minutes, most of it rebuilding HNSW
(4 min 46 s on its own).

## Pitfalls

- **A layout that only governs new rows.** `SET STORAGE` changes nothing already written. A
  migration that looks complete leaves every old row where it was.
- **The obvious rewrite doesn't rewrite.** `UPDATE chunks SET embedding = embedding` keeps the TOAST
  pointer: the toaster reuses an unchanged out-of-line value. `VACUUM FULL` fetches every value back
  and stores it again under the current setting.
- **Moving one value moves another.** A row has one size budget; keeping a column in pushes the next
  largest out. Measure the whole query, not the column you moved.
- **Two databases on one volume.** A second Postgres container started on the same Docker volume
  corrupted the local catalog midway through this work. One container per volume, always.

## Try it

Build the stand-in and see which columns live out of line, then move one and look again.

```sh
pnpm scale:standin 312 --random-vectors
pnpm toast:bench --cold
psql "$DATABASE_URL" -c "alter table scale.chunks alter column tsv set storage main" \
                     -c "vacuum full scale.chunks"
pnpm toast:bench --cold
```

Look at the "% out of line" line and at the text side's `toast blocks (read …)`. Then predict, before
you run it, what `text` `main` as well would do to the heap size.
