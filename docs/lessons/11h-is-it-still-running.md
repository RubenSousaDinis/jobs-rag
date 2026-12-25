> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 11h. Is it still running?

> Code at tag [`lesson-11h`](../../../../tree/lesson-11h). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A long job writes `running` when it starts and `ok` or `failed` when it ends. If the process is killed,
nobody writes the ending. The row says `running` for ever, and it is wrong.

The usual fix is a guess: "older than three hours, so it must be dead". Guess too short and you double
a slow run that was fine. Too long, and you find out late.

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
  decides, before every try, whether a crawl is due. The day's crawl may always start once. Any other
  start needs fewer than 3 crawls in the last 24 hours.
- [`src/lib/crawl/store.ts`](../../../../blob/lesson-11h/src/lib/crawl/store.ts): `readCrawlState`
  takes the lock for a moment and reads the rows while it holds it.
- [`src/service/server.ts`](../../../../blob/lesson-11h/src/service/server.ts): `readLastCrawl` reports
  a dead crawl as `failed`, and how long ago a crawl last ended `ok`.
- [`scripts/alarm/judge.mjs`](../../../../blob/lesson-11h/scripts/alarm/judge.mjs): the alarm fails when
  that is over 36 hours, whatever the newest row says.
- PR: [#123](https://github.com/RubenSousaDinis/jobs-rag/pull/123)

The limit counts rows in `crawl_runs`, not a number in memory. A counter in memory is back to zero after
every restart, and restarts are the problem.

## What was measured

The commands need a local Postgres in `DATABASE_URL`, except those for `daily.test.ts`. "Lost" rows are
the same test with that guard taken out.

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen | Crawler killed mid-crawl, started again | crawls at once, ends `ok` | measured | `pnpm vitest run src/lib/schedule/crawl-daily.test.ts -t SIGKILL` |
| Chosen | Every crawl killed, 20 restarts: reruns | 2 | measured | `pnpm vitest run src/lib/schedule/daily.test.ts -t "dies every time"` |
| Lost: no limit | The same | 20 | measured | the same |
| Chosen | A crawl that keeps losing the database: tries in one day | 3 | measured | `… daily.test.ts -t "inside one process"` |
| Lost: a limit for killed crawls only | The same | 23 | measured | the same |
| Chosen | Most crawls in any 24 h, 2,000 random five-day stories | 4 | measured, fake clock | `… daily.test.ts -t stories` |
| Chosen | Health's answer for a killed crawl | `failed` | measured | `pnpm vitest run src/service/health.test.ts -t "process is gone"` |
| Lost: one look at row and lock | A crawl that ends during the look | reported `failed` | measured | `… health.test.ts -t "looked up"` |

Why 4 and not 3: after any start that the limit allows, at most 3 crawls lie in the last 24 hours. The
day's own crawl can add one. Each has its own token cap, so a day can spend at most 4 caps, crawls by
hand aside. A rerun should cost less, because boards already written are not embedded again. We did
not measure that.

## Pitfalls

**A lock and a row are two facts, read at two moments.** A query sees the rows as they were when it
started, but the list of locks as it is now. A crawl that ends in between shows `running` and no lock:
a healthy run that looks dead. The schedule avoids this by holding the lock while it reads. Health should
never take a lock a crawl might want, so when a row looks dead it looks once more. The lock was free
before that second look, so a run that had ended now shows its ending.

**"Is it due?" goes stale.** If the lock is held at start, the crawler waits 15 minutes and tries again.
By then the other run may have finished well. The question belongs before each try.

**Who marked it dead must not matter.** The next holder of the lock marks dead rows as `failed`. That
can be the embedding script, not a crawl, and it must not cancel the catch-up. So a row marked
"interrupted" counts the same. A restart does not run again a crawl that failed on its own: it would
probably fail again.

**A limit for the failure you had in mind.** Our first version limited only killed crawls. When the
database drops its connections, the crawl can still write a plain `failed`, and that path had no limit.
Limit the starts, not the reasons.

**A small success can hide a big failure.** A crawl of three boards by hand ends `ok`. It must not count
as the day's crawl, or tell the alarm that all is well.

**A new row can hide old trouble.** If every crawl is killed, an alarm that reads only the newest row still
passes while one is running. "When did it last work?" can't be reset by starting something.

## Try it

Remove the limit and watch what stops you. In `src/lib/schedule/daily.ts`, change
`startedInWindow >= MAX_CRAWLS_BEFORE_RERUN` to `false`, then:

```sh
pnpm vitest run src/lib/schedule/daily.test.ts
```

Several tests fail. Read the one named "holds inside one process too". No restart is involved there: what
made the crawl start again? Then put the line back.
