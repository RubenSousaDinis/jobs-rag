> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 1h. A cache you fill once goes cold

> Code at tag [`lesson-1h`](../../../../tree/lesson-1h). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Lessons 1d and 1e load everything a search reads into memory when the service starts. That fixes the
first search after a deploy. It says nothing about the first search after a quiet hour. Memory is
shared: a crawl, a vacuum or another container can push pages out, and nobody notices until a
visitor pays for reading them back.

That is what the live app showed. After at least 50 minutes without a search, the first one ran past
the 4 s deadline and the page said "Search is unavailable". So did the second. The third took 1.3 s.
The same stages that took 2–3 s cold took 11–15 ms when repeated, so the query plans were fine.

We don't know *what* had gone cold. There are three suspects: relations that never fitted in
`shared_buffers`, the chunk text (kept only in the operating system's cache), and pages replaced
since boot. So this PR does two things: it repeats the warm-up while the service runs, and it makes
each run report what it found missing. A fix built on a hypothesis should carry the measurement that
can refute it.

## What was built

- [`src/service/keep-warm.ts`](../../../../blob/lesson-1h/src/service/keep-warm.ts): the schedule.
  The next run is set when the last one has ended, so two can't overlap. A failed run logs one line
  and the schedule goes on. Stopping the service cancels a run in progress.
- [`src/service/prewarm.ts`](../../../../blob/lesson-1h/src/service/prewarm.ts): per relation, the
  milliseconds and the pages that were not in `shared_buffers`.
- [`src/service/main.ts`](../../../../blob/lesson-1h/src/service/main.ts): the warm-up gets a database
  connection of its own. The pool has 10, and one search wants up to three at once.
- [`src/service/server.ts`](../../../../blob/lesson-1h/src/service/server.ts): successful health checks
  are no longer logged. One every 30 seconds pushed the search timings out of the log's last 100 lines
  in under an hour, which is why there was so little evidence to start from.
- PR: see the 1h row in `docs/plan.md`.

## What was measured

`pnpm service` with a 3 s interval, on a private Postgres 17 with 64 MB of `shared_buffers` and the
fixture corpus (1,561 chunks, stand-in vectors), on a laptop SSD. All measured, from the log lines.

| Run | Pages read | Not in shared buffers | Total |
|---|---|---|---|
| Boot, just after a database restart | 1,472 | 1,472 | 85 ms |
| Next two runs | 1,472 | 0 | 63 and 79 ms |
| After loading an 88 MB table over them | 1,472 | 1,472 | 73 ms |
| Next run | 1,472 | 0 | 83 ms |
| Database stopped (two runs) | failed, `ECONNREFUSED` | n/a | n/a |
| Database back | 1,472 | 1,472 | 75 ms |

Look at the last column: here, cold and warm take the same time. The laptop's operating system still
had every page in its own cache, so nothing touched the disk, and most of the total is round trips.
The page count shows the difference and the time doesn't. On a spinning disk the time is expected to
show it too, but this test can't prove that.

**The effect on the live server is not measured yet.** Nor do we know yet which suspect is right. After
the next deploy the log will say: pages "read" on a relation mean it had left `shared_buffers`; a slow
chunk text with no pages read points at the operating system's cache; a relation under "skipped past"
was never loaded, and repeating the warm-up won't help it.

## Pitfalls

- **A counter that wasn't what its name says.** `pg_stat_get_xact_blocks_fetched` sounds like "this
  transaction". It holds whatever the session hasn't reported yet, and Postgres reports at most once a
  second. The first version said a warm index was fully cold, because it counted the previous run too.
  A test that ran the warm-up twice caught it. The fix is to read the counter before and after, inside
  one transaction, and subtract.
- **"Not in shared buffers" is not "read from disk".** Postgres asks the operating system either way.
  You need the count and the time together.
- **`setInterval` overlaps.** If a cold run takes longer than the interval, a second one starts on top.
  Schedule the next run from the end of the last.
- **Very long timeouts fire at once.** Past 2^31 ms, Node's `setTimeout` fires after 1 ms. An
  unbounded setting could turn "once a month" into a tight loop, so the setting has a maximum.
- **Dropping the connection doesn't stop the work.** On shutdown, a statement Postgres is still running
  goes on without its client. It has to be cancelled.

## Try it

Start the service with a short interval, and watch the log:

```sh
SEARCH_SERVICE_SECRET=$(openssl rand -hex 32) SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS=10 pnpm service
```

In `psql`, create a table larger than `shared_buffers` and run `select pg_prewarm('your_table')`. Which
relations does the next line say were read again? Now fill the cache with `select count(*)` on the same
table instead. Why does far less go cold? (Look up "ring buffer" in the Postgres source,
`src/backend/storage/buffer/README`.)
