> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5ac. Dead rows in a test about order

> Code at tag [`lesson-5ac`](../../../../tree/lesson-5ac). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Postgres doesn't remove a row when you delete it. It marks the row dead, and a **vacuum** removes it
later. A vacuum may only remove a row that no open **snapshot** could still see. If any session in the
database holds a snapshot that is too old, `VACUUM` succeeds and leaves the dead rows where they are.

"Too old" is easy to reach by accident. A snapshot's age is set by the oldest write transaction still open
on the whole server, in any database. So a snapshot taken a millisecond ago can be too old, because a
different test file, in a different database, has been loading data for two seconds.

## What was built

One test changed, and no product code:
[`search-order.test.ts`](../../../../blob/lesson-5ac/src/lib/rag/search-order.test.ts).

The test checks that the text search doesn't depend on where rows sit in the table. It wrote every row
back in another order with `DELETE`, `INSERT` and `VACUUM`, then compared the hits. Now:

- It rewrites the table with `TRUNCATE`, which starts new, empty files. No snapshot can keep a dead row
  in them. It does this before both searches, once in each direction.
- It checks that the index holds only live rows before it compares anything.
- It checks that a scan really meets other rows first after the rewrite.
- A second connection holds an old snapshot from start to end. The condition that broke the old test
  is now always there.

PR: [#67](https://github.com/RubenSousaDinis/jobs-rag/pull/67) (issue #65).

## What was measured

All values are measured, on 22 December 2026, on a 10-core Mac with Postgres 17. The probes and loops that
counted failures were temporary and are not in the repo. The first table is easy to see again: in the
test, change `truncate chunks` to `delete from chunks` and run
`pnpm vitest run src/lib/rag/search-order.test.ts`. It fails with 92 and 1,078 entries where 46 and 539
are live.

The search reads the size of each group of candidates from the index, and the index counts dead rows
too. From those sizes it decides how much to read. In all five failures of the first watched run, one of
the two vacuums had left 1,561 dead rows, one for every live row:

| | Index entries, two groups | Hits |
|---|---|---|
| Clean table | 46 and 539 | 54 |
| Dead rows left behind | 92 and 1,078 | 31 |

The order of the rows had nothing to do with it. The search does change its results when there are dead
rows. That is a known issue (#32), and this test isn't about it.

| Conditions | Old test fails | New test fails |
|---|---|---|
| A second connection holds an old snapshot | 10 of 10 | 0 of 20 |
| Beside two full suites, with a session that keeps taking short snapshots | 2 of 28 | 0 of 28 |

With the protection it tests removed from the search, the new test fails 5 times out of 5.

Which session does this in a normal run? The likely one is **autovacuum**, Postgres' own cleaner. We ran the
old steps when its worker was seen in the test's database:

| Write transaction open in another database | Old steps gave other hits |
|---|---|
| Yes | 3 of 26 |
| No | 0 of 56, and 0 of 71 beside a full suite |

## Pitfalls

- **Our probe caused the failures it was looking for.** It read `pg_stat_activity` from inside the test's
  database, and each read takes a snapshot: 5 failures in 61 runs. The same probe from another database
  gave 0 in 56. It showed the mechanism, but it couldn't tell us how often the failure happens.
- The failures in the issue left no message, so we can't prove they had this cause. Without a session of ours
  in the database, only the runs timed to autovacuum failed.
- More load was not enough. 150 runs beside a suite, and 904 more rewrites, never left a dead row.
- `VACUUM` reports success either way. Only `VACUUM VERBOSE` says "dead but not yet removable".
- Another test in this file, about chunk ids, failed twice while we measured. One cause is possible: while a
  vacuum moves new rows into the index, both copies are counted, and "engineer" goes from 1,146 entries to
  2,292, past the limit of 2,000. All 667 searches in that state gave other results. That is the search, not
  the test, so it is reported in #65 and not fixed here.

## Try it

Open two `psql` sessions on a scratch database. In the first:

```sql
create table t as select generate_series(1, 1000) as n;
```

In the second, `begin isolation level repeatable read; select 1;`. Back in the first:

```sql
delete from t;
vacuum verbose t;
```

Find "dead but not yet removable". Now `commit` in the second session and vacuum again: the rows go.

Then fill the table again (`insert into t select generate_series(1, 1000);`), open the snapshot in the second
session again, and use `truncate t` instead of `delete`. Vacuum, and explain why the snapshot no longer
matters.
