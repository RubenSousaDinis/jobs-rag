> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5t. A filter that lives in another table

> Code at tag [`lesson-5t`](../../../../tree/lesson-5t). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A search filter is cheap when the database can find the rows that pass it without looking at the
rows that don't. Our chunks table carries copies of the job's filter fields (function, seniority,
country, salary, date) so a filtered search never has to visit the jobs table. One field was left
out: employment type. It was checked with a lookup into `jobs` by primary key, once per chunk.

That is fine when the value is common: the first few hundred chunks pass and the query stops. It is
a disaster when the value is rare. "Part-time" is 3% of jobs. To find 5,000 part-time chunks, the
candidate count read about 230,000 chunks and did 230,000 lookups. The text side and the HNSW walk
paid the same per-row price. On the server the search ran past its 4 s deadline and answered 503.

The cost of a filter depends on the value, not only on the column. Test the rare values.

## What was built

- [`drizzle/0006_chunks_employment_type.sql`](../../../../blob/lesson-5t/drizzle/0006_chunks_employment_type.sql):
  adds `chunks.employment_type` and an index, and fills it with a table rewrite.
- [`src/lib/rag/filters.ts`](../../../../blob/lesson-5t/src/lib/rag/filters.ts): the filter is now
  a plain column comparison, as for the other filter fields.
- [`src/lib/crawl/store.ts`](../../../../blob/lesson-5t/src/lib/crawl/store.ts): the crawl writes
  the column on insert and keeps it in step when a job changes.
- [`src/lib/rag/search-filter-reads.test.ts`](../../../../blob/lesson-5t/src/lib/rag/search-filter-reads.test.ts):
  counts the index scans on `jobs` during a whole `search()`, from Postgres' own statistics.
- [`scripts/filter-bench.ts`](../../../../blob/lesson-5t/scripts/filter-bench.ts): one rare value per
  filter kind on the 487k-chunk stand-in, EXPLAIN and wall clock.
- PR: 5t (issue #184)

## What was measured

All on the stand-in (`pnpm scale:standin 312 --random-vectors`: 487,032 chunks, 62,088 jobs), local
Postgres 17 with 128 MB shared buffers. "Cold" evicts shared buffers but not the OS page cache.
Old and new code ran against the same database, so the HNSW graph was the same. Measured with
`pnpm filter:bench`.

| Search (filter) | Stage | Old | New |
|---|---|---|---|
| marine biology data pipelines (part-time) | candidate count, buffers | 972k | 1.9k |
| | candidate count, warm | 374 ms | 2.4 ms |
| | text side, cold | 116 ms | 4.9 ms |
| | whole search, cold / warm | 3,472 / 2,335 ms | 1,505 / 193 ms |
| customer support tooling (contract) | whole search, cold / warm | 2,391 / 1,116 ms | 515 / 216 ms |
| frontend react (hybrid + part-time) | whole search, cold / warm | 743 / 743 ms | 33 / 40 ms |

The top 10 jobs were the same, old and new, for all ten bench searches.

What lost:

| Variant | Result |
|---|---|
| Resolve the filter to job ids once, as company does | Helps the count. Doesn't help the HNSW walk: each visited row is compared against an array of up to 57k ids (part-time HNSW: 202 ms, the same as the per-row lookup's 179 ms) |
| Backfill with `UPDATE chunks ... FROM jobs` | Still running after 13 min, then stopped. Every new row version went into every index, the HNSW graph included, one at a time |
| Backfill with a table rewrite (`ALTER COLUMN ... TYPE ... USING`) | **Chosen.** 4 min 2 s for the rewrite and every index rebuilt in bulk |

Other filter kinds were checked the same way (seniority, function, salary, date, country, company):
none does a per-row lookup, and all ran in under 35 ms warm.

## Pitfalls

- **The first "after" run looked worse.** The vector stage went from 0.7 s to 2.2 s warm. But the
  rewrite had rebuilt the HNSW graph, so the old run and the new run used different graphs, and
  with 128 MB of shared buffers the cache state between runs moved the numbers by seconds. Running
  old and new code against the *same* database showed the real change: 134k buffers down to 95k on
  the HNSW path, and the same top 10.
- **An UPDATE is not a cheap backfill on a table with an HNSW index.** Pages were full, so no row
  version could be a HOT update (one that skips the indexes). That meant 487k separate graph inserts.
- **USING can't contain a subquery.** The lookup goes in a temporary function (`pg_temp`), which
  disappears when the migration's session ends.
- **The old design was measured, at the wrong size.** PR 5 chose the per-row lookup on the pilot
  corpus (4k jobs), where it was cheaper. At 15× the size, a rare value made it read the whole table.

## Try it

```sh
pnpm scale:standin 312 --random-vectors
pnpm filter:bench --only part-time
```

Then put the old line back in `filterConditions`, the one that returns
`(select jf.employment_type from jobs jf where jf.id = c.job_id) = any(...)`, and run it again.
Look at the candidate count's `Buffers:` line. Then try `employmentTypes: ["FullTime"]`. It is just
as fast with either version, because a common value stops the scan early. Only the rare value
shows the problem.
