> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5ah. The tie-break that read the disk

> Code at tag [`lesson-5ah`](../../../../tree/lesson-5ah). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Postgres keeps a row in an 8 KB page and moves a long row's large values to a side table, TOAST
(lesson 1f). "Large" is relative. The toaster moves the largest value it may, then the next, until the
row fits in about 2 KB. If you pin the two biggest columns in place, it goes on to small ones: a
64-character hash, a two-letter country code in an array.

So a query can touch a tiny column and pay a random disk read for it, once per row. The result is
right, `EXPLAIN` shows no odd plan, and a warm laptop hides it completely. When the hot tables fit in
memory and TOAST doesn't, count the TOAST blocks, not the milliseconds.

## What was built

- [`src/lib/rag/search.ts`](../../../../blob/lesson-5ah/src/lib/rag/search.ts): the text side drops
  duplicates by id before it scores. It checks a location against the `jobs` table when that means
  few rows. The candidate count starts from `jobs` and reads the passing jobs' chunks by index.
- [`src/lib/rag/search-toast-reads.test.ts`](../../../../blob/lesson-5ah/src/lib/rag/search-toast-reads.test.ts):
  counts TOAST blocks (must be 0) and compares 60 searches with a plain, unoptimised statement.

## What was measured

All measured on a 504,060-chunk stand-in (`pnpm scale:standin`). Its TOAST is 328 MB; the server's is
327 MB. No `tsv` is out of line there. 26% of hashes are, and 22% of `countries` values.

**The suspect was innocent, the place was right.** The issue blamed long `tsv` values. They were
inline. Two other things read TOAST:

1. Dropping duplicates with `distinct on (score, …, hash)` compared the hash of every returned row.
2. A location filter, checked row by row, read each row's `countries` and `regions`.

TOAST blocks read per search, 86 queries, old and new code on the same database, buffers emptied first:

| Stage | Old: median · p90 · max | New | Warm median, old → new |
|---|---|---|---|
| Text side | 189 · 398 · 2,355 | 0 · 0 · 0 | 44 → 52 ms |
| Candidate count (chunk heap pages) | 2,397 · 19,961 · 96,711 | 2,014 · 2,159 · 2,309 | 21 → 28 ms |

Then the server's state, imitated: 2 GB of shared buffers holding the heap and indexes, TOAST on a disk
limited to 100 reads a second (Docker's `--device-read-iops`), one run each:

| Search | Stage | Old | New |
|---|---|---|---|
| backend engineer payments | text | 2,176 ms, 180 reads | 124 ms, 0 reads |
| typescript react | text | 1,699 ms, 111 | 21 ms, 0 |
| software engineer, remote, Europe | candidates | 9,330 ms, 2,975 | 334 ms, 0 |
| account executive, US, sales, 30 days | text | 9,022 ms, 1,380 | 706 ms, 0 |

What was refuted:

| Suspect | Finding |
|---|---|
| Long `tsv` in TOAST | 0 of 504,060 rows |
| CPU of ranking | 12 to 390 ms warm on a laptop. It can't make 2 s alone unless the server is many times slower, but it is what remains |
| JIT compilation | 0 of 71 searches, any stage. The first version of the fix did trigger it |
| Heap or index reads | None missing in the imitation, and it was still slow |
| Dead rows, pending index entries | Not needed: the stand-in has none and is slow. Not excluded as an extra on the server |

What lost:

| Variant | Why |
|---|---|
| Forbid sequential scans for the count | Fixed most, but "US, sales, last 30 days" went from 0 to 1,703 TOAST reads |
| Raise the planner's row cost up to 20,000-fold | Did not remove them: it doesn't know which values are out of line |
| Always check location by job | 0 TOAST, but up to 41,000 heap pages for one search |

## Pitfalls

- **A saved sort can cost more than the sort.** The old comment said the sort keys were reused "to
  avoid a second sort". Sorting at most 2,000 rows by id in
  memory is far cheaper than 180 disk reads.
- **`enable_seqscan = off` is a price, not a ban.** It adds 10^10 to the plan's cost. A small scan of
  `jobs` then looked huge, Postgres switched JIT on, and every search took 250 ms more.
- **The second run is faster for free.** Comparing old then new without emptying the operating
  system's cache made identical code look up to four times faster. Blocks don't have that problem.
- **Not the live server.** The stand-in proves the reads and the imitation shows the time. The
  server's stage log after the deploy is the last word.

## Try it

```sh
pnpm scale:standin
psql "$DATABASE_URL" -c "select count(*), count(pg_column_toast_chunk_id(hash)) as hash_out,
  count(pg_column_toast_chunk_id(countries)) as countries_out,
  count(pg_column_toast_chunk_id(tsv)) as tsv_out from scale.chunks"
```

Then put `distinct on (s.score, r.cover, c.position, c.job_id, c.hash)` back in `textQuery` and run
`search-toast-reads.test.ts`. The results stay the same and the test fails. Why would no test of the
results have caught it?
