> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5k. The sixth run of a query can get a different plan

> Code at tag [`lesson-5k`](../../../../tree/lesson-5k). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A database driver that *prepares* statements sends the SQL once and the values separately. Postgres
then plans that statement for the values it was given (a *custom plan*). After five runs of the same
SQL text on one connection, it also prices a *generic plan*, made without looking at the values, and
keeps it if it looks no dearer. That saves a few milliseconds of planning per run.

The catch is that a generic plan guesses every unknown value. For full-text search it assumes a
tsquery matches 0.5% of the rows, and that `job_id < $1` keeps a third of them. When the real values
are far from those guesses, the generic plan can be wildly wrong. Nothing in the code changes, and
`EXPLAIN` doesn't show it, because `EXPLAIN` always plans with the values.

## What was built

- [`src/lib/rag/search.ts`](../../../../blob/lesson-5k/src/lib/rag/search.ts): `textSettings` adds
  `plan_cache_mode = force_custom_plan`, `SET LOCAL` in the text side's transaction, so every text
  statement is planned for its own tsquery and slice.
- [`src/lib/rag/search.test.ts`](../../../../blob/lesson-5k/src/lib/rag/search.test.ts): runs
  `textSide()` on a connection forced to generic plans and counts the heap blocks it touched from
  `pg_statio`. It uses a ×32 copy of the fixture, because at 1.5k chunks both plans are the same.
- [`scripts/text-cv-bench.ts`](../../../../blob/lesson-5k/scripts/text-cv-bench.ts) (`pnpm
  text:cv-bench`): per query, pages read by relation in a cold and a server-like cache state, plus a server
  time estimate. It covers 15 synthetic CV-style queries and the 50 plain ones.
- [`scripts/scale-standin.ts`](../../../../blob/lesson-5k/scripts/scale-standin.ts): the stand-in
  now has the deployed row layout (`tsv` MAIN, 256-d embedding PLAIN), whatever migrations the local
  database has run.
- PR: 5k (issue #121).

## What was measured

All numbers are measured on the 504k-chunk stand-in, with Docker on a laptop SSD. "server est" is warm
time + uncached TOAST reads × 10 ms. Command: `pnpm text:cv-bench --set cv|plain`.

| | Before | After |
|---|---|---|
| Worst CV query, server est | D1 6,346 ms, A3 1,343 ms, D2 468 ms | A3 385 ms, D1 360 ms, A2 252 ms |
| D1 heap pages touched | 86,710 | 1,824 |
| Largest heap read, CV set | 86,710 | 4,642 |
| Results, top 200 per query | — | identical, 15/15 CV and 50/50 plain |
| Fixture eval (text) | recall@10 96.5%, MRR 0.904 | same |

D1 is a 13-word SRE query. Its last tier ("any of the words") holds 147,330 chunks, and the cap reads
a 0.4% slice of it. The custom plan ANDs the tsquery bitmap with the job-id bitmap and reads about
640 rows. The generic plan guessed 2,520 rows for the tier, so it skipped the job-id bitmap. It read
all 147k rows and filtered them, an 8 s statement. It switched in only after other queries with the
same tier count had run five times on the connection, which is why running D1 alone looked fine.

What lost, or wasn't the answer:

- **Moving `tsv` inline.** The first stand-in kept every long chunk's `tsv` in TOAST, and the bench
  blamed TOAST. Migration 0003 had already fixed that layout on the server. The local database was just
  behind on migrations, and the stand-in copied it. A copy with `tsv` MAIN removed the TOAST reads
  but not D1's 6.6 s.
- **Not fixed here: location filters.** All 11 plain queries with a country or region filter read
  1.3k–9k TOAST pages, and the other 39 read none. A remote job's country list is long enough to be
  stored out of line (`countries` for 108k of 504k chunks), so the filter detoasts it row by row.
  With a PT/ES filter, CV queries read 10k–16k TOAST pages. This is a storage question for its own
  PR.

## Pitfalls

- **A stand-in is only as good as its layout.** `create table … (like public.chunks)` copies column
  storage from whatever the local `public` has. Check `attstorage` and `pg_column_toast_chunk_id()`
  against production before trusting page counts.
- **`EXPLAIN` lies by omission here.** It plans with literal values, so it shows the custom plan.
  To see what a prepared statement really ran, use `auto_explain`, or count the pages a real call
  read (`pg_statio_*`).
- **Order-dependent benchmarks.** Running one query alone and in a sequence gave 0.3 s and 8 s. Run
  benches the way the service runs: one long-lived connection, many queries.
- **`pg_statio` is database-wide.** An autovacuum pass during one measurement once charged 77k heap
  reads to a query that reads 1.8k. The bench now marks such rows `(noisy)`.

## Try it

1. `pnpm scale:standin`, then `pnpm text:cv-bench --set cv --only D1`. Note the heap pages.
2. In `textSettings`, remove the `plan_cache_mode` line and run the full `--set cv`. D1's heap
   pages jump from about 1.8k to about 87k. Why does `--only D1` still look fine?
3. Exercise: the vector side and the count statement are prepared too. Pick one, run it six times
   on one connection with `auto_explain` on, and find out whether its plan changes.
