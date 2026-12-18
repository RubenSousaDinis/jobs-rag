> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5j. Rank by id, read the text last

> Code at tag [`lesson-5j`](../../../../tree/lesson-5j). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A hybrid search ranks 200 chunks on each side, fuses them, and shows about 20 cards. Until this
change, both sides returned each chunk's heading and text with its id, which is 400 passages per
search. About 20 to 50 of them reach the screen.

Selecting a column is cheap only while its value sits in the row. Postgres moves large values out
of line into the table's TOAST relation (lesson 1f), and then reading one costs a random read. On
the server's spinning disks that is about 10 ms. The fix is a rule that holds beyond this project:
**rank with the smallest columns you can, and fetch the wide ones only for the rows that survive.**

## What was built

- [`src/lib/rag/search.ts`](../../../../blob/lesson-5j/src/lib/rag/search.ts): the vector and text
  statements select `id, job_id` only. After fusion and grouping, the details stage reads heading and
  text for the chunks the cards show (each card's best chunk and up to 5 matched ones) in one query,
  alongside the copies and the chunk totals.
- [`src/lib/rag/group.ts`](../../../../blob/lesson-5j/src/lib/rag/group.ts): `ChunkHit` is now just
  `{ id, jobId }`.
- [`src/lib/rag/search-late-text.test.ts`](../../../../blob/lesson-5j/src/lib/rag/search-late-text.test.ts):
  fingerprints of the cards for 10 searches. They were written by the code before the change, and
  the code after it must match them.

## What was measured

The stand-in has 487,032 chunks (the fixture corpus ×312, random vectors, all of production's
indexes) and 62,088 jobs, in Postgres 17 with 2 GB of shared buffers. Heap, indexes, jobs and
term_stats were prewarmed, and the TOAST relation was evicted before every search. TOAST pages read
per whole `search()` are measured over 4 hybrid queries. The hot set is the chunks heap, its
indexes, jobs and term_stats.

| Variant | TOAST reads per search | Hot set (stand-in) |
|---|---|---|
| Today's storage, before 5j | 144 – 1,095 | 1,591 MB |
| (a) today's storage + 5j | 135 – 1,084 | 1,591 MB |
| (c) today's storage + 5j + depth 100 (not shipped) | 70 – 1,023 | 1,591 MB |
| 0003 storage, before 5j | 280 – 353 | 1,965 MB |
| **(b) 0003 storage + 5j** | **18 – 21** | 1,965 MB |
| (d) 0003 storage + 5j + 256 dims (not shipped) | 14 – 18 | 1,477 MB |

On today's storage 5j barely helps. Only 5.5% of texts sit out of line there; the reads come from
the embeddings (vector side) and the tsvs (text side), which ranking needs. On 0003's storage it's
the other way round: ranking reads nothing from TOAST, and almost every read left is a text, which
5j cuts from 400 to the 20–46 shown. The two changes only work together.

At production's size (the server warms 1,806 MB today) the estimates are about 2.2 GB for (b) and about
1.75 GB for (d). Only (d) fits the ~1.8 GB of buffers the server can hold.

## Pitfalls

- **An approximate index makes a flaky golden test.** HNSW's graph depends on the order rows were
  inserted, and the fixture's chunk ids differ between builds. One hybrid query in ten gave
  different cards on two builds of the *old* code. The golden test runs the vector side on the
  exact path and seeds vectors from each chunk's content, not its id.
- **`EXPLAIN ANALYZE` hides this cost.** It never sends its rows, so it never reads the text it
  selects. Measure the real call.
- **A smaller depth looks like a free win.** Depth 100 halves the rows read, but it changes which
  chunks get fused, so it needs an eval before it ships.

## Try it

On the stand-in, run one search with the TOAST relation evicted, before and after 5j, and count:

```sh
psql "$DATABASE_URL" -c "select toast_blks_read from pg_statio_all_tables where relname = 'chunks'"
```

Predict first: on today's storage, how many of the 400 rows' texts are out of line?
