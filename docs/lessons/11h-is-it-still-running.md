> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 11h. Is it still running?

> Code at tag [`lesson-11h`](../../../../tree/lesson-11h). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A long job writes `running` when it starts and `ok` or `failed` when it ends. If the process is killed,
nobody writes the ending. The row says `running` for ever, and it is wrong.

The usual fix is a guess: "older than three hours, so it must be dead". Pick a short limit and you
kill, or double, a slow run that was fine. Pick a long one and you find out late.

A lock held by a database session is better evidence. The crawl takes a Postgres **advisory lock** (a
lock on a number, not on a row) before it writes its row, and gives it back after it has written the
ending. When the process dies, Postgres ends its session and frees the lock. So `running` with the
lock free means dead, at any age. `running` with the lock held means "maybe alive": wait.

Running a dead job again needs one more thing, a limit. If it died because it ran out of memory, it
will probably die again.

## What was built

Our daily crawl starts at 03:17 UTC. Before this change, it caught up at start only if the last crawl
had *started* over 24 hours ago. A crawl killed at 04:01, on a machine back at 09:53, had started 6.6
hours ago. Nothing ran until the next night, and
the alarm had no way to see it.

- [`src/lib/schedule/daily.ts`](../../../../blob/lesson-11h/src/lib/schedule/daily.ts): `crawlDue`
  decides, before every try, whether a crawl is due. An interrupted one is, unless 3 crawls started in
  the last 24 hours.
- [`src/lib/crawl/store.ts`](../../../../blob/lesson-11h/src/lib/crawl/store.ts): `readCrawlState`
  takes the lock for a moment and reads the rows while it holds it.
- [`src/service/server.ts`](../../../../blob/lesson-11h/src/service/server.ts): `readLastCrawl` reports
  a dead crawl as `failed`, and how long ago a crawl last ended `ok`.
- [`scripts/alarm/judge.mjs`](../../../../blob/lesson-11h/scripts/alarm/judge.mjs): the alarm fails when
  that is over 36 hours, whatever the newest row says.

The limit counts rows in `crawl_runs`, not a number in memory. A counter in memory is back to zero after
every restart, and restarts are the problem.

## What was measured

A real crawler process on a scratch database, with synthetic boards. Its embedding request was held for
ever, so `kill -9` always landed mid-crawl.

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen | Crawls started when every one is killed, 5 starts | 3, then one log line per start | measured | `scripts/crawl-daily.ts --fixtures`, `kill -9` |
| Chosen | Crawls in any 24 h, worst case, runs by hand aside | 4 | from the rule | `daily.test.ts` |
| Chosen | Health's answer after the kill | `failed`; it was `running` | measured | `GET /v1/health` |
| Chosen | Health query, 1,000 rows, median | about 1.2 ms, with one look or two | measured | a loop of 300 calls |
| Lost: no limit | Crawls when every one is killed | one per restart | measured | the limit removed, tests run |
| Lost: one look at row and lock | A run that ends during the look | reported `failed` | measured | the second look removed, tests run |

Why 4 and not 3: a rerun needs fewer than 3 crawls in the last 24 hours, so there are never more than 3
right after one. The scheduled crawl is never stopped, and it can come once more in the same 24 hours.
Each crawl has its own token cap, so the most a day can spend is 4 caps. A rerun should cost
less, because boards already written are not embedded again. We did not measure that.

## Pitfalls

**A lock and a row are two facts, read at two moments.** A query sees the rows as they were when it
started, but the list of locks as it is now. A crawl that ends in between shows `running` and no lock:
a healthy run that looks dead. The schedule avoids this by holding the lock while it reads. Health only
watches, and should never take a lock a crawl might want. So when a row looks dead, health looks once
more. The lock was already free before that second look, so a run that had ended now shows its ending.

**"Is it due?" goes stale.** If the lock is held at start, the crawler waits 15 minutes and tries again.
By then the other run may have finished well. Asking once, before the wait, would crawl twice. The
question belongs before each try.

**Who marked it dead must not matter.** The next holder of the lock marks dead rows as `failed`. That
can be the embedding script, not a crawl. If only `running` rows were run again, an embedding run at the
wrong moment would cancel the catch-up. So a row marked "interrupted" counts the same. A crawl that
failed on its own, or stopped at a safety limit, does not: it would probably do the same again.

**A new row can hide old trouble.** An alarm that reads only the newest row passes every day on a machine
that kills every crawl, if it looks while one is running. "When did it last work?" can't be reset by
starting something.

## Try it

Remove the limit and watch what stops you. In `src/lib/schedule/daily.ts`, change
`startedLast24h >= MAX_CRAWLS_BEFORE_RERUN` to `false`, then:

```sh
pnpm vitest run src/lib/schedule/daily.test.ts
```

Four tests fail. Read the one named "holds inside one process too". No restart is involved there: what
made the crawl start again? Then put the line back, and set the limit to 1. Which crawl never gets its
second try?
