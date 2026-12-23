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

A test failed once with `expected 911 to be less than 60`, and left no other trace. All values below are
measured, on 23 December 2026, with Postgres 17 on a Mac. Every command starts with
`pnpm tsx scripts/half-moved-index.ts`.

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
reads in all four databases we watched (`autovacuum`; the number of wide reads changes from run to run).

**Does the live search do this?** We copied the test data 312 times, to 487,032 chunks, and ran 150
queries with the real limit of 2,000 (`full`):

| | Clean | Half moved |
|---|---|---|
| Queries that read by the slice alone | 0 | 0 |
| Most chunks read from the table by one query | 3,744 | 3,756 |
| A word in 1,962 chunks: counted | 1,962 (after the vacuum) | 2,052 |
| The same word: chunks scored | 1,962 (after the vacuum) | 1,583 |

At this size it doesn't read more from the table. It does score fewer chunks when a count crosses the limit,
so results can change for a moment. That is a known issue (#32).

To compare the tests, put this line after `loadFixtureCorpus` in `search.test.ts`, with and without our
`vacuum analyze`, and run `pnpm vitest run src/lib/rag/search.test.ts`:

```ts
await (await import("../../../scripts/half-moved-index")).freezeHalfMoved(db.sql, db.url, { tier: 1, size: 58 });
```

| State forced | Old file | New file |
|---|---|---|
| `size: 58` | 4 tests fail, 3 of 3 runs | 0 fail, 2 of 2 runs |
| `size: 92` | 3 tests fail, 2 of 2 runs | 0 fail, 2 of 2 runs |

Three more runs stopped before testing anything: the state was gone before we could hold it.

## Pitfalls

- **We can't prove what the original failure was.** We know this state happens by itself, fails the same
  check, and can give exactly 911. But we chose the rows that give 911, and the failed run kept no plan.
- The first guess was dead rows, the cause in lesson 5ac. The fixture load leaves none.
- The second guess was that 911 counted index entries, not chunks read. In this plan it is both.
- One failing test was reported, but four can fail for this reason. Fixing only the reported one would
  have left three.
- Two protections can hide each other. The search has a slice and a limit. With the limit removed, every test
  in the file still passed, because the slice was enough. The new test turns the slice off, and fails with 585
  chunks read instead of 60.
- We didn't measure table sizes between 1,561 and 487,032 chunks. Somewhere between them the plan changes.

## Try it

You need a local Postgres with pgvector, and its address in `DATABASE_URL`.

```sh
pnpm tsx scripts/half-moved-index.ts states
```

Find the four states and compare the tier counts with the live chunks. Then, in the printed plan, find
`Rows Removed by Filter`. Why does Postgres read the slice through the job index and not the word index?
Look at the cost of each `Bitmap Index Scan`: the word index is priced with its pending list.
