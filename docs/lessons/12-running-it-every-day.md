> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

> **Incomplete (PR 11b). The run on the machine is 11c.** Built and tested locally against fixtures
> and a fake clock; the schedule has not run on the machine yet, and GitHub has not fired the alarm
> yet. Every place marked **[11c]** waits for that run. Untagged until then.

# 12. Running it every day: a schedule, a lock, and an alarm that can't leak

> Code on [`main`](../../../../tree/main), until this lesson is complete and gets its tag.

## The concept

A search index is only as good as its last crawl. Running the crawl by hand works until the day
nobody does. Running it on a schedule raises three questions, and this lesson answers each one.

First, **what if two runs meet?** A crawl and a long `pnpm embed` must never write at the same time.
A Postgres advisory lock settles it: the second one waits, retries, and gives up politely.

Second, **what if the run is stopped halfway?** Docker stops a container with SIGTERM. The process
that gets the signal must be the one that holds the lock, or the lock outlives the stop.

Third, **who notices when it silently stops?** Not the crawler: a crawler that never starts can't
report that it never started. Something outside has to look, on its own schedule, and complain.

## What was built

PR 11b:

- [`src/lib/schedule/daily.ts`](../../src/lib/schedule/daily.ts): the schedule as pure functions.
  `nextRunAt` (03:17 UTC, strictly after now), `shouldCatchUp` (last crawl more than 24 h ago),
  `runDay` (retry every 15 min for up to 6 h, then one log line and skip the day). Tested with a
  fake clock: 19 tests, no waiting.
- [`scripts/crawl-daily.ts`](../../scripts/crawl-daily.ts): the thin shell. It refuses to start
  without `CRAWL_DAILY_MAX_TOKENS`, before it connects to anything, and runs the crawl in its own
  process.
- [`src/service/server.ts`](../../src/service/server.ts): `/v1/health` answers `{database}` to
  anyone and the crawl details only to a second secret.
- [`scripts/alarm/`](../../scripts/alarm/) and
  [`.github/workflows/crawl-alarm.yml`](../../.github/workflows/crawl-alarm.yml): the alarm, twice a
  day, in plain JavaScript with no dependencies.
- [`deploy/self-hosted/compose.yaml`](../../deploy/self-hosted/compose.yaml): the `crawler` service,
  off until its profile is turned on.

### The signal goes where the lock is

The obvious design is a scheduler that spawns `pnpm crawl` once a day. Then the container's process
tree is tini, then tsx, then the scheduler, then a child running the crawl. A SIGTERM has to travel
the whole chain, and any link that doesn't forward it leaves the crawl running, holding the lock,
after Docker thinks it stopped it.

So the crawl runs inside the scheduler's process. Its handler logs one line and exits. The database
ends the session, and a session-level advisory lock goes with it.

At first the container started it with the `tsx` command, which forks. We relied on tsx to relay
SIGTERM to its child. It does, but it also kills a child that hasn't reacted after about 30 ms more, so
the handler wasn't certain to run. Since PR 1i the container runs `node --import tsx`: tini, then the
scheduler, with nothing in between ([lesson 1i](1i-who-gets-the-signal.md)).

A test proves it end to end: start the container's command, let the crawl hang in its embed call, send
SIGTERM, then take the lock from another connection. In PR 11b, removing the handler's
`process.exit(143)` made it fail: the lock was still held when the test gave up waiting.

### Crawl rows and embed rows

`crawl_runs` holds both crawls and `pnpm embed` runs. "When did the last crawl run?" must not be
answered by an embed run, or a week of failed crawls hides behind one manual embed. Every reader
(health, the home page's `lastCrawlAt`, catch-up) filters on the same expression, `RUN_KIND_SQL`,
which also reads rows written before the `kind` column existed.

### An alarm that can't leak

The alarm runs on GitHub's machines, in a repository that will be public. Its logs are public. So:

- It downloads nothing at run time: Node's built-ins and the runner's own Node. The one action,
  `checkout`, is pinned by commit SHA, and the job can only read the repository.
- It holds a secret that opens the health details and nothing else. The search secret never
  reaches CI.
- The URL and the secret never reach any output. Errors are rewritten into a fixed vocabulary
  ("no answer: the request timed out", "no answer: network error (ECONNREFUSED)") instead of
  passing on the error message, which can contain the host name. A test runs every failure path
  with marker values and checks that no marker appears in stdout, stderr or the step summary.

It fails when the last crawl is more than 36 h old, ended `failed` or `aborted`, reached the token
ceiling, or nothing answers. A failed workflow is what makes GitHub send the e-mail.

## What was measured

| What | Value | Measured / estimated | Command |
|---|---|---|---|
| Alarm cost | ~60 billed minutes a month of 2,000 free (2 runs a day, each billed as 1 minute) | Estimated | — |
| Health queries under a flood of public and authorised requests | 1 per 5-second interval | Measured | `pnpm vitest run src/service/health.test.ts` |
| Lock after SIGTERM to the wrapper | free | Measured | `pnpm vitest run src/lib/schedule/crawl-daily.test.ts` |
| Same, without `process.exit(143)` | still held: the test fails | Measured (mutation) | same |
| A real daily run: time, requests, tokens | **[11c]** | | |
| The crawler container's memory | **[11c]** | | |

> **2026-12-22, PR 1i:** the container no longer has the wrapper. The command in the two SIGTERM rows
> now stops `node --import tsx` instead, so it doesn't reproduce them; the test at commit `56888c3`
> still does.
> With the new command the lock is free too, and the handler's line is there as well.

## Pitfalls

- A process tree is easy to get wrong in your head. We checked that tsx relays SIGTERM with a
  scratch script before building on it. The check was true and not enough: it never tried a busy
  child, which tsx kills ([lesson 1i](1i-who-gets-the-signal.md)).
- `${VAR:?}` in a compose file fails `docker compose config` for every service, including the ones
  that don't need the variable. The check that the token cap is set lives in the script instead.
- An HTTP error object can carry the URL in its message. Printing `err.message` in a public log
  would have published the service's address.

## Try it

Run the schedule against fixtures, with no network and no keys:

```sh
# No VOYAGE_API_KEY: nothing is embedded and nothing is sent anywhere.
env -u VOYAGE_API_KEY DATABASE_URL=postgres://… CRAWL_DAILY_MAX_TOKENS=1000 \
  pnpm tsx scripts/crawl-daily.ts --once --fixtures fixtures/synthetic
```

Then run it again while another session holds the crawl lock
(`select pg_advisory_lock(1785684595)`). It should say it could not crawl and exit 1, writing no
row. That is the retry path, one step at a time.
