> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 10l. Scheduled jobs on serverless: where the result lives

> Untagged; the code is on `main` after PR 10l (branch `10k-daily-example`, issue #70, PRD 006
> option b).

## The concept

`/match/example` shows a synthetic CV matched against real open jobs, made once a day. "Once a day"
needs two things: something that wakes up on a schedule, and somewhere to put the result where the
page can find it.

On a server you own, both are easy: a crontab line and a file on disk. On a serverless platform
like Vercel, the first still is (Vercel Cron calls a URL of yours at a fixed hour), but the second
breaks. A deployment's files are fixed when it is built. A function can write to its own temporary
disk, but that disk belongs to one instance, which may be gone in minutes; the next request may run
on another instance, and the next deployment starts clean. So a file written at runtime is seen by
almost nobody. PR 10j's loader read `data/match-example/today.json` and, on Vercel, would always
have found nothing.

The one idea: **a scheduled job's output goes to shared storage, never to the function's disk.**
Here that is a table in the app database, which every instance and every deployment reads.

## What was built

- `src/app/api/cron/match-example/route.ts`: the URL Vercel Cron calls (`vercel.json`: `15 5 * * *`,
  and `15 11 * * *` as the retry Vercel doesn't do itself).
- `src/lib/match/example/daily.ts`: the handler. It checks `Authorization: Bearer $CRON_SECRET` in
  constant time, skips the day if a row exists, takes an advisory lock, runs the real match pipeline
  with the synthetic CV, and stores only a matched outcome with an answer and at least 3 jobs with
  cited reasons (PRD 006).
- `src/lib/match/example/store.ts`: table `match_examples` (one row per UTC day, `day` unique).
- `src/lib/match/example/load.ts`: the page reads the newest row; any failure shows the committed
  fallback.
- `src/lib/llm/match/match.ts`: `ownWindow`, so a scheduled run takes none of the visitors' 30 daily
  matches but still goes through the ledger and the $2 day budget.

## What was measured

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen: table in the app database | one cron call, end to end | 18.0 s, HTTP 201 | measured (local `next dev`, fixture corpus, live Anthropic) | `curl -H "Authorization: Bearer …" localhost:3107/api/cron/match-example` |
| Chosen | cost of that call | $0.084705 (Haiku $0.000341, Opus $0.084364) | measured, ledger rows | `select … from llm_usage` |
| Chosen | second call the same day | 9 ms, HTTP 200, $0, 0 new rows | measured | same `curl` |
| Chosen | one stored row | 53 KB JSON, 23 KB on disk | measured | `pg_column_size(body)` |
| Chosen | 20 page loads | 0 new ledger, limit or example rows | measured | 20× `curl /match/example`, then counts |
| Lost: file on the function's disk | rows visible to other instances | none | by construction | n/a |

The file variant wasn't measured because it can't work on this host: an instance can't see a file
another instance wrote. A committed file (a nightly CI job that commits and redeploys) would work.
It lost because every day would bring a commit and a deployment, and a real job ad's text would end
up in git, which spec §20 forbids.

## Pitfalls

- **An unset secret must refuse, not allow.** The obvious `header === "Bearer " + secret` lets
  through `Bearer undefined` when the secret is missing. The handler refuses every call when
  `CRON_SECRET` is empty or blank, and compares SHA-256 digests with `timingSafeEqual`, so the
  comparison takes the same time whatever the header is.
- **Cron calls can come twice.** Vercel doesn't promise exactly one call, and anyone holding the
  secret can call by hand. The handler checks today's row first (free), then takes a Postgres
  advisory lock so an overlapping call gets 409 instead of paying for a second match. The unique
  `day` column is the last guard.
- **"Within the hour" is the precision, and there is no retry.** On Hobby, `15 5 * * *` fires at
  some point between 05:00 and 05:59 UTC, and a failed call isn't called again. A second entry at
  11:15 is the retry: on a good day it finds today's row and spends nothing. The page also accepts
  yesterday's row as fresh.
- **The scheduled job is a client of your own limits.** Run through the visitor path unchanged, the
  example would have taken one of the site's 30 daily matches. It brings its own window instead,
  and still stops at the $2 day budget.
- **`sql.json()` failed here** because drizzle's `connect` replaces postgres.js' serialisers. The
  store writes `JSON.stringify(…)::jsonb`, as the query cache does.

## Try it

Run the handler's tests and break the idempotency check (10 minutes, needs the Docker Postgres):

```sh
pnpm vitest run src/lib/match/example/daily.test.ts
```

Then in `daily.ts`, make both `storedExampleFor(sql, day)` checks (before and under the lock)
return `false`, and run again. Only "a second call the same UTC day spends nothing" fails. The
unique `day` still stops a second row, so the table looks fine, but the second match has already
been paid for by then: the test counts model calls, and that count goes up. Now restore only the
check under the lock: the test passes again, at the price of one lock round-trip per call.
