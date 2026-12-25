> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 12. Running it every day: a schedule, a lock, and an alarm that can't leak

> Code at tag [`lesson-12`](../../../../tree/lesson-12). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A search index is only as good as its last crawl, so the crawl has to run every day without a person.
That raises three questions:

- **What if two runs meet?** A crawl and a long `pnpm embed` must not write at the same time. Both take
  one **advisory lock**, a named lock that Postgres keeps for a session. If it is taken, the daily crawl
  waits and tries again.
- **What if a run is stopped halfway?** Docker stops a container with a signal, SIGTERM. The process
  that gets it must be the one that holds the lock.
- **Who notices when it stops?** Not the crawler: one that never starts can't report that. Something
  outside has to look, on its own schedule.

## What was built

- [`daily.ts`](../../../../blob/lesson-12/src/lib/schedule/daily.ts): the schedule as pure functions,
  tested with a fake clock. Crawl at 03:17 UTC. At start, crawl at once if the last crawl started over
  24 h ago. If a crawl can't start, try every 15 minutes for up to 6 hours, then skip the day.
- [`crawl-daily.ts`](../../../../blob/lesson-12/scripts/crawl-daily.ts): runs it. It refuses to start
  without a daily token cap.
- [`compose.yaml`](../../../../blob/lesson-12/deploy/self-hosted/compose.yaml): the `crawler` service,
  off until its profile is turned on.
- [`server.ts`](../../../../blob/lesson-12/src/service/server.ts): `/v1/health` tells anyone if the
  database answers. The last crawl's status and age need a second secret.
- [`scripts/alarm/`](../../../../blob/lesson-12/scripts/alarm/crawl-alarm.mjs) and
  [`crawl-alarm.yml`](../../../../blob/lesson-12/.github/workflows/crawl-alarm.yml): the alarm, twice a
  day on GitHub.
- PRs: 11b built it, and 11g finished this lesson with the real runs. Later parts have their own
  lessons: [1i](1i-who-gets-the-signal.md), [11d](11d-alarm-force.md), [11e](11e-search-probe.md).

**The signal goes where the lock is.** The crawl runs inside the scheduler's process, not in a child. On
SIGTERM that process logs one line and exits. Its database session ends, and the lock goes with it.

**The alarm can't leak.** Its logs are public. So it never prints the service's address or the secret,
and it replaces error messages, which can hold a host name, with fixed phrases. Its secret can't open
search. It fails when the last crawl is over 36 h old, ended `failed` or `aborted`, or reached the token
ceiling, and when health gives no good answer. GitHub can then e-mail the owner.

## What was measured

### Three good days

Each crawl started at 03:17 UTC and read 3,568 boards. All measured, from the server's crawl log.

| Day | Took | Jobs added / changed / removed | Voyage tokens |
|---|---|---|---|
| 12-23 | 4 h 06 min | 1,006 / ~2,491 / 1,251 | 1,610,866 |
| 12-24 | 3 h 00 min | 788 / ~1,342 / 909 | 1,071,814 |
| 12-25 | 1 h 41 min | 182 / ~248 / 204 | 268,273 |

The changed counts are approximate. We didn't measure why the days differ so much. These crawls ran
before the [check for boards without a page](11f-boards-without-a-page.md), estimated to add about 15
minutes. The crawler's memory wasn't measured on these days.

### The days before

| Day | What stopped it | What noticed | What changed |
|---|---|---|---|
| 12-19 | The database restarted under the crawl | Not recorded | Nothing recorded. A new crawl began 15 min later |
| 12-20 | Docker restarted at ~02:10, and that crawl died. The containers stayed down, so 03:17 was missed | The search alarm, red from 05:13. Nobody read it for 14 h | Our build runs now check that alarm when they start. We wrote a [watchdog](5u-a-watchdog-that-only-starts.md) |
| 12-21 | Docker had restarted again at 23:33 the night before, during an image build on the server. The containers stayed down | The person deploying | A crawl ended well at 22:17. Later, builds [moved off the server](1j-build-where-you-can-afford-it.md) |
| 12-22 | Docker restarted at 04:01. The crawl died at board 700 | No alarm: the repository had moved, and its secrets hadn't | The secrets were added that night |

We never proved why Docker restarted. The watchdog isn't working yet either: on 12-25 its scheduled task
still had no permission to reach Docker.

### From about 4,000 jobs to 57,536

Our pilot had 4,190 jobs in 33,604 chunks. This is the full size, against the
[estimates](../spec.md#13-measurements) made from 50 boards:

| | Estimated | Measured (factory log, issue #41) |
|---|---|---|
| Jobs | 48,000–67,000 | 57,536 |
| Chunks | 205,000–285,000 | 486,137 |
| Tokens for the first index | 65–95 M | 62.5 M, pilot included |
| Jobs new or changed a day | 500–750 | ~3,497, ~2,130, ~430 |
| Tokens a day | 0.7–1 M | 1.61 M, 1.07 M, 0.27 M |

The jobs estimate held. Chunks came to 1.7 times the highest estimate, and only the third day stayed
under the daily ones. The first full crawl, run by hand without embedding, took 2,627 s and its
container peaked at about 213 MB of memory. Once all the chunks had vectors, every search on the
deployed app failed: we had tuned the queries on the pilot, on a laptop, and they were too slow on the
server's disks. Lessons [1d](1d-warm-indexes.md) to [1g](1g-embedding-256.md) are part of the repair.

### The lock

A test sends SIGTERM during a busy crawl and then takes the lock from another connection. It passes as
built. Without the handler's `process.exit(143)`, the crawl doesn't stop when asked and the test fails.
Both measured, on a local Postgres: `pnpm vitest run src/lib/schedule/crawl-daily.test.ts`.

## Pitfalls

- **An alarm needs a reader.** Red for 14 hours is the same as silent.
- **A twice-daily alarm isn't punctual.** The workflow asks for 07:41 and 19:41 UTC. On 12-23 and 12-24
  GitHub started it 4 to 7.5 hours late (`gh run list --workflow crawl-alarm.yml`). On 12-24 the server
  went down at 11:07, and the alarm failed at 15:06.
- **A killed crawl can't say it died.** Its row says `running` until the next crawl marks it `failed`.
- **An embed run is not a crawl.** Both write to `crawl_runs`. Without a filter on the kind, one manual
  embed hides a week of failed crawls.
- **Test at full size, on the real disks, before going live.**

## Try it

Replay 12-22 with the real schedule and the real alarm rule. No keys, no database:

```sh
pnpm exec tsx -e '
import { nextRunAt, shouldCatchUp } from "./src/lib/schedule/daily.ts";
import { judgeHealth } from "./scripts/alarm/judge.mjs";
const started = new Date("2026-12-22T03:17:00Z");   // the scheduled start of the crawl that died
const restarted = new Date("2026-12-22T09:53:00Z"); // a person started the containers again
console.log("catch up:", shouldCatchUp(started, restarted));
console.log("next crawl:", nextRunAt(restarted).toISOString());
const lastCrawl = { status: "running", ageHours: 16.4, ceilingReached: false }; // at 19:41
console.log("alarm:", judgeHealth(200, { database: "ok", lastCrawl }, 36));
'
```

No catch-up, no crawl until the next day, and an alarm that would have said ok. The catch-up rule asks
when the last crawl *started*, not whether it finished. Write a rule that would have crawled again on
12-22. Then ask what it does, and what it spends, when every crawl dies at board 700.
