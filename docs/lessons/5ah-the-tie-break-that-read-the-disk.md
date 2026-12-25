> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5ah. The tie-break that read the disk

> Code at tag [`lesson-5ah`](../../../../tree/lesson-5ah). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Postgres keeps a row in an 8 KB page and moves a long row's large values to a side table, TOAST
(lesson 1f). "Large" is relative. The toaster moves the largest value it may, then the next, until the
row fits in about 2 KB. Pin the two biggest columns in place and it goes on to small ones: a
64-character hash, a two-letter country code in an array.

So a query can touch a tiny column and pay a random disk read for it, once per row. The result is
right, and a warm laptop hides the cost. When the hot tables fit in memory and TOAST doesn't, count
the TOAST blocks, not only the milliseconds.

## What was built

- [`src/lib/rag/search.ts`](../../../../blob/lesson-5ah/src/lib/rag/search.ts): the text side drops
  duplicates by id before it scores. For up to 10,000 rows a search, it checks a location on the
  chunk's own arrays when they are in the row, and on the chunk's job when they were moved out. The
  candidate count starts from `jobs` and reads the passing jobs' chunks by index.
- [`src/lib/rag/search-toast-reads.test.ts`](../../../../blob/lesson-5ah/src/lib/rag/search-toast-reads.test.ts):
  counts TOAST blocks and compares 60 searches with a plain, unoptimised statement.

## What was measured

All on a 504,060-chunk stand-in (`pnpm scale:standin`). Its TOAST is 328 MB and the server's 327 MB, but
nobody has looked at the server's rows. So this shows the cause on the stand-in; on the server it is
**likely**, no more.

The issue blamed long `tsv` values. In the stand-in none is out of line; 26% of hashes and 22% of
`countries` values are. Two things read them: dropping duplicates with `distinct on (score, …, hash)`,
and a location filter applied row by row.

90 searches, old and new code on one database, 2 GB of shared buffers. Median · p90 · max:

| Stage | | Old | New |
|---|---|---|---|
| Text side | TOAST blocks | 202 · 513 · 2,342 | 0 · 0 · 384 |
| | Heap pages | 1,563 · 3,118 · 5,663 | **1,698 · 5,013 · 7,848** |
| | Warm ms | 42 · 180 · 391 | 40 · 174 · 385 |
| Candidate count | TOAST blocks | 0 · 412 · 2,945 | 0 · 0 · 0 |
| | Heap pages | 2,330 · 20,779 · 96,923 | 2,287 · 2,438 · 2,531 |
| | Warm ms | 31 · 317 · 1,960 | 11 · 24 · 84 |

The text side pays for its TOAST with heap pages: a row checked one by one must be read, where an index
could have skipped it. "supply chain planner" in Mexico went from 228 heap pages to 7,848, and from 17
to 34 ms. That is a good trade only while the heap stays in memory.

It is also not zero everywhere. Three of the 90 searches still read 275 to 384 blocks. They are broad
and also ask for remote ads that name no place. Of 299 random location searches, 20 still read some.
A CV match asks for exactly that, with long queries: over 15 CV-style queries from Portugal the median
went from 1,384 blocks to 450, not to 0. From the US it did reach 0, from 2,108.

With TOAST evicted and the disk limited to 100 reads a second (a limit we set, not the server's), one
run each. Location and function filters are our guess at what these failed live searches used:

| Search | Stage | Old | New |
|---|---|---|---|
| warehouse supervisor Texas | text | 4.6 s, 451 reads | 0.3 s, 0 |
| | candidates | 8.7 s, 1,182 | 0.2 s, 0 |
| supply chain planner Mexico | text | 5.2 s, 513 | 0.2 s, 0 |
| video editor Los Angeles | text | 10.3 s, 1,158 | 0.3 s, 0 |
| software engineer, remote, Europe, or no place named | text | 4.1 s, 402 | **3.7 s, 384** |

This is the worst case: every read misses. The server finds about 78% of its TOAST reads in memory.

What was refuted, on the stand-in: long `tsv`; heap and index reads (all in memory, still slow); JIT
(none of 71 bench searches used it: 50 plain, 15 CV-style, 6 by location). What remains is ranking's
CPU, up to 390 ms warm on a laptop.

What lost:

| Variant | Why |
|---|---|
| Forbid sequential scans for the count | "US, sales, last 30 days" went from 0 to 1,703 TOAST reads |
| Raise the planner's row cost 20,000-fold | The worst search still read 2,300: the planner doesn't know what is out of line |
| Scan `jobs` once for the location, then probe a hash | 0 TOAST, but "cargo knot" in EMEA went from 57 to 127 ms: a full scan for a few dozen rows. Now it takes 6 ms. The first version of this PR did this; review caught it |
| No row limit, or 40,000 | At 40,000, 30 of 299 searches got over 30 ms slower, one by over a second |

## Pitfalls

- **One plan was bad and one looked fine.** `EXPLAIN` showed the count's sequential scan of up to 97,000
  pages at once. The text side's plan had nothing odd in it; only its buffer counts gave it away.
- **`enable_seqscan = off` is a price, not a ban.** It adds 10^10 to a plan's cost. A scan of `jobs`
  then looked huge, Postgres switched JIT on, and every search took 250 ms more.
- **A bound per step isn't a bound.** The first limit applied to each of up to six steps, so one search
  could read six times it.
- **The second run is faster for free.** Timing old then new without emptying the operating system's
  cache made identical code look up to four times faster.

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
