> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5ae. A test that changed two things

> Code at tag [`lesson-5ae`](../../../../tree/lesson-5ae). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A before-and-after test makes a claim about one change: "I changed X, and the result stayed the same". That
only works if X is the only thing that changed.

Databases make this hard. In Postgres, an `UPDATE` writes a new copy of each row and leaves the old
one until a **vacuum** removes it. New rows also wait in a side list of the word index (a GIN index), the
**pending list**, until something moves them into the main index. Postgres does both jobs in the background,
with **autovacuum**, at a time you don't choose. So a test that updates every row changes the rows and
also changes the state of the index, and that state keeps moving while the test runs.

## What was built

One test changed, and no product code:
[`search-order.test.ts`](../../../../blob/lesson-5ae/src/lib/rag/search-order.test.ts).

The test checks that search results don't depend on chunk ids. It searched, reversed every id with an
`UPDATE`, and searched again. Under load, about 1 run in 160 failed. Now:

- It writes the table twice, the same way both times: `TRUNCATE`, insert in the same order, `VACUUM`. Only the
  ids differ, and it checks that they really are in the opposite order.
- The `VACUUM` empties the pending list before any search, so a later autovacuum has nothing to move.
- It checks that the index holds only live rows, for the words of all five queries, after each round of searches.
- A second connection holds an old snapshot from start to end, so dead rows would stay if the test made
  any (lesson 5ac).

PR: [#71](https://github.com/RubenSousaDinis/jobs-rag/pull/71) (issue #68).

## What was measured

All values are measured, on 22 December 2026, on a 10-core Mac with Postgres 17. The probe was temporary. Its
code and commands are in the PR, under "Probe".

The search scores at most 2,000 candidate chunks. It sizes each group of candidates from the index, and the
index counts every copy it holds. For the query "engineer"
(`P_MODE=states pnpm vitest run src/lib/rag/zz5ae.test.ts`):

| State | Index entries |
|---|---|
| Clean | 573 |
| After the `UPDATE` | 1,146 |
| While a vacuum, slowed down on purpose, moves the new rows | 2,292 |

Above 2,000, the search reads only part of the group, and other jobs come back.

**Does a real autovacuum do this?** We ran the old steps, waited for Postgres' own autovacuum to reach the
table (`P_MODE=auto`), and kept searching. Results changed in 16 of 20 runs, and the index
reached the same 2,292 entries with nothing slowed down. Each run searched 12 times in a row and read the index size
after each search. So the size "before" a search is the one read after the search before it, and the first search of
each run isn't counted:

| Index size around the search | Searches with other results |
|---|---|
| Above 2,000 both times | 26 of 26 |
| At or below 2,000 both times | 0 of 162 |

**Is it what happens in a normal run?** We ran the old steps 980 times under load, with their own timing, while
another database watched for autovacuum (`P_MODE=plain`). Six runs failed, always on "engineer":

| Autovacuum worker on the table | Runs | Failed |
|---|---|---|
| Seen at some point | 132 | 6 |
| Never seen | 848 | 0 |

In five of the six, the worker was in its index cleanup step when the update finished. We first saw it 0.35 to
1.5 seconds before that. In the sixth, we saw it running `ANALYZE` on the table, which also empties the pending
list when autovacuum runs it; that link is less certain. The index size was read just after each failed search, not
during it: above 2,000 in two of the six, and 1,146 in the other four.

**Old against new.** We started a slowed vacuum before the second round of searches. Both tests then waited the same way:
until the index passed 2,000 entries, the vacuum ended, or 20 seconds passed.

| Test | Failed | Most index entries seen |
|---|---|---|
| Old | 9 of 10 | 2,292 |
| New | 0 of 10 | 573 |

The old run that passed peaked at 1,924 entries, under the limit. In the new test the vacuum had nothing to move, so it
always ended before the searches. In 10 earlier runs the new test waited only 20 ms, so the vacuum was still running
during the searches: 0 failed, and the index stayed at 573.

The new test can still fail for the right reason. With `c.id` back as the tie-breaker in the search, it fails 5
times out of 5. To see it, replace `c.job_id, c.hash` with `c.id` in the two lines of `textQuery` in `search.ts` that
sort the hits, and run `pnpm vitest run src/lib/rag/search-order.test.ts`.

## Pitfalls

- **The first guess was close, but the order was wrong.** The issue said an autovacuum starts after the update.
  In five of the six failures it was already running. The likely trigger is the rows the test had just loaded.
- **Turning autovacuum off for the table was the easy fix.** We didn't choose it. The setting would stay for the later
  tests in the file, and dead rows would still be there. Leaving nothing to clean needs no setting.
- **A rare failure needs a lot of runs.** At 1 in 160, a hundred green runs prove little. We compared the two
  versions in a forced condition instead, and did not repeat the 980 runs with the new test.
- The search still does this when a vacuum runs after a crawl. That is a product question, issue #32, and
  this PR doesn't change it.

## Try it

See the index count rows twice. In `psql`, on a scratch database:

```sql
create table t (id int, v tsvector) with (autovacuum_enabled = false);
create index on t using gin (v);
insert into t select n, to_tsvector('simple', 'engineer') from generate_series(1, 1000) n;
vacuum t;
update t set id = -id;
set enable_seqscan = off;
explain (analyze, timing off) select 1 from t where v @@ 'engineer' limit 1;
```

Find "Bitmap Index Scan" and its actual `rows`. Then run `vacuum t;` and the `explain` again. Which number would you
use to decide how much to read? Now replace the `update` with a `truncate` and an insert, and compare.
