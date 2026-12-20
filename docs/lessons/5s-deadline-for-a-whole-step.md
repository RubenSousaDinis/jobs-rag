> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5s. A deadline for the whole step, not for one call in it

> Code at tag [`lesson-5s`](../../../../tree/lesson-5s). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A timeout bounds what it wraps, and nothing else. The search service gave Voyage's fetch a 2 s
timeout and believed "the embed step takes at most 2 s". But the step was three things in a row:
read the query cache in Postgres, call Voyage, write the cache. Only the middle one had a timeout.
When the daily crawl loaded the database, the step ran to 3.9 s and the whole search missed its
4 s deadline.

The fix is to put the deadline where the promise is made: on the step. One `AbortSignal` for the
step, handed to every part of it, and a race so that even a part that ignores the signal can't hold
the step past its deadline. `AbortSignal.any([a, b])` makes that signal from two others: it aborts
when either does. Here, either the step's 2 s run out (`AbortSignal.timeout`) or the caller gave up
(the request's own deadline).

The second idea: combining is not replacing. `{ ...init, signal: AbortSignal.timeout(2000) }`
reads like "add a timeout", but it throws away whatever signal the caller passed.

## What was built

- [`src/lib/rag/search.ts`](../../../../blob/lesson-5s/src/lib/rag/search.ts): the embed step gets
  `AbortSignal.any([deps.signal, AbortSignal.timeout(QUERY_EMBED_TIMEOUT_MS)])`.
- [`src/lib/rag/query-cache.ts`](../../../../blob/lesson-5s/src/lib/rag/query-cache.ts):
  `embedQuery` takes the signal. The cache read is cancelled in Postgres when it fires (not just
  abandoned, which would keep a pooled connection busy). The embedder gets the signal. The cache
  write is waited for only while the step has time. `untilAborted(work, signal)` is the race.
- [`src/lib/search/embedder.ts`](../../../../blob/lesson-5s/src/lib/search/embedder.ts): the fetch
  combines the caller's signal with its own 2 s instead of replacing it.
- [`src/service/main.ts`](../../../../blob/lesson-5s/src/service/main.ts): every service log line
  starts with an ISO-8601 UTC timestamp, and `deploy/self-hosted/compose.yaml` keeps 3 × 10 MB of
  logs, so the next failure can be read after the fact.

## What was measured

All measured locally (Postgres 17, a stand-in Voyage on 127.0.0.1 that answers after 5 s), with the
real `pnpm service` entry and `curl`.

| Variant | Case | Result | Command |
|---|---|---|---|
| Before (main) | cache table locked by another session | 503 after 4.03 s; log `embed 4003+ (running)` | lock + `curl /v1/search` |
| After | cache table locked | 200 text-only, `timeout`, 2.05 s, embed 2011 ms | same |
| Both | Voyage silent for 5 s, cache free | 200 text-only, embed ≈ 2.00 s | `curl` |
| After | Voyage sends headers, stalls the body 5 s | 200 text-only, embed 2006 ms | `curl` |
| After | Voyage in 100 ms, then the same query again | hybrid, 145 ms; then cache hit, 2.8 ms | `curl` × 2 |

The "Both" row is the negative result: the fetch's own 2 s timeout already worked. The bug was never
in the call that had the timeout; it was in the parts next to it.

## Pitfalls

- A fake slow embedder that ignores signals is the honest test. A test embedder that honours the
  signal proves only that the signal arrives; one that doesn't proves the step is bounded anyway.
- Abandoning a query is not cancelling it. The first version raced the cache read and moved on; the
  blocked `select` stayed in `pg_stat_activity`, holding one of the service's 10 connections. The
  test now checks that the query is gone from Postgres.
- Making the step stop at the deadline changed an older test's premise: the service's concurrency
  slot used to stay taken while a deaf embedder ran on. Now search() returns at the deadline, so the
  slot frees then. With the real Voyage fetch the request is aborted, so no work is left behind.
- The timer is only as punctual as the event loop. The crawler runs in its own container, not in the
  service's process, so it can't block the service's timers; it can still take CPU from it.

## Try it

Make the cache write slow and check the answer doesn't wait for it.

```sh
pnpm vitest run src/lib/rag/search-embed-deadline.test.ts -t "cache write"
```

The test holds `lock table query_cache in share mode` (reads pass, writes wait). The search still
answers hybrid within 2.2 s, because the vector is in hand and the write is only waited for while the
step has time. Change `untilAborted(write, signal)` back to `await write` and watch it take 5 s.
