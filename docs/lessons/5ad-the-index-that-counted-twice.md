> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5ad. The index that counted twice

> Code at tag [`lesson-5ad`](../../../../tree/lesson-5ad). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Our word index is a Postgres **GIN** index: for each word, the list of chunks that hold it. Updating it
for every new row is slow, so Postgres first puts new rows in a small waiting area, the **pending list**.
A vacuum later moves them to the main index, one word after another.

A search reads both places. While the move is under way, a new chunk is in the pending list and already
under some words of the main index, so it can be counted twice. The rows a search returns stay right,
because Postgres checks them again. But a **count** taken from the index alone is too high.

Our text search takes such counts. It sorts matching chunks into groups, called tiers, and reads the best
tiers whole while they fit a limit. The first tier that doesn't fit is read only for a **slice** of the jobs.

## What was built

- [`search.test.ts`](../../../../blob/lesson-5ad/src/lib/rag/search.test.ts): the file now runs
  `vacuum analyze` after loading its data, so nothing is left to move. A failure prints the tier counts and
  the whole plan. One new test checks the limit when no tier is sliced.
- [`half-moved-index.ts`](../../../../blob/lesson-5ad/scripts/half-moved-index.ts): starts a very slow
  vacuum and cancels it halfway. The index then stays in that state, so we can study it.

The search itself didn't change. PR: [#72](https://github.com/RubenSousaDinis/jobs-rag/pull/72) (issue #69).

## What was measured

A test failed once with `expected 911 to be less than 60`. All values below are measured, on 23 December
2026, with Postgres 17 on a Mac. Commands start with `pnpm tsx scripts/half-moved-index.ts`.

The test's query, with a limit of 60 (`states`, and `exact` for the last row):

| State of the index | Count, tiers 1 and 2 | Slice of the jobs | Chunks read from the table |
|---|---|---|---|
| Nothing moved, or all moved | 6 and 46 | 1.2%, of tier 3 | 60 |
| Two of the three words moved | 6 and 58 | 74.5%, of tier 2 | 1,232 |
| All three moved, list not emptied | 12 and 92 | 41.7%, of tier 2 | 652 |
| Only part of the rows new, chosen to fit | 6 and 78 | 55.4%, of tier 2 | 917, of them 911 in the slice |

Tiers 1 and 2 really hold 52 chunks, which fit. Counted too high, tier 2 doesn't, so it is sliced. On this
small table, Postgres then reads every chunk of the slice's jobs and throws most away. There were no dead
rows in any of these states.

Postgres does this by itself. With nothing slowed down, its own cleaner, **autovacuum**, gave the wide
reads in all four databases we watched (`autovacuum`).

**Does the live search do this?** We copied the test data 312 times, to 487,032 chunks, and ran 150
queries with the real limit of 2,000 (`full`), alone and with three filters, which make the slice larger.
The most chunks one query read from the table:

| Filter | Jobs that pass | Clean | Half moved |
|---|---|---|---|
| None | 100% | 4,056 | 4,069 |
| Senior, engineering, remote | 2.5% | 5,928 | 5,947 |
| Portugal | 12.6% | 5,432 | 5,443 |
| Remote | 28.1% | 8,736 | 8,764 |

No query read its slice through the job index alone, so at this size the move adds almost nothing. Reads
above 2,000 happen when clean too: some conditions are checked only after a chunk is read.

One thing does change. When a count crosses the limit, fewer chunks are scored: for one word, 1,583 and not
1,962. Results can change for a moment. That is a known issue (#32).

To compare the tests, put this line after `loadFixtureCorpus` in `search.test.ts`, then run
`pnpm vitest run src/lib/rag/search.test.ts`:

```ts
await (await import("../../../scripts/half-moved-index")).freezeHalfMoved(db.sql, db.url, { tier: 1, size: 58 });
```

"Old" is the file from `main` before this PR, "new" is this PR's, both with that line added.

| State forced | Old file | New file |
|---|---|---|
| `size: 58` | 4 tests fail, 3 of 3 runs | 0 fail, 2 of 2 runs |
| `size: 92` | 3 tests fail, 2 of 2 runs | 0 fail, 2 of 2 runs |

Three more runs stopped in setup: the state was already gone.

## Pitfalls

- **We can't prove what the original failure was.** We know this state happens by itself, fails the same
  check, and can give exactly 911. But we chose the rows that give 911, and the failed run kept no plan.
- The first guess was dead rows, the cause in lesson 5ac. The fixture load leaves none.
- Two protections can hide each other: the slice and the limit. To see it, delete the line
  `limit ${candidates}` in `textQuery` (`search.ts`) and run `pnpm vitest run src/lib/rag/search.test.ts`.
  Every old test passes, because the slice is enough. The new test turns the slice off, and fails with
  `expected 585 to be 60`.
- "Not at full size" isn't "never". With 10 copies (`full 10`, 15,610 chunks), rows waiting in the list were
  enough: queries used the job index alone and read up to 13,374 chunks, against 2,000 when clean.

## Try it

You need a local Postgres with pgvector, and its address in `DATABASE_URL`.

```sh
pnpm tsx scripts/half-moved-index.ts states
```

1. For each of the four states, compare the tier counts with the live chunks. Which tier is sliced, and why?
2. The script prints two whole plans: one halfway, one after the vacuum. In each, find
   `Bitmap Index Scan on chunks_tsv_idx` for the first tier, and note its cost (the number after `..`).
3. The table holds the same chunks both times. What made the cost change, and how does that explain which
   index Postgres used for the slice in the halfway plan?
