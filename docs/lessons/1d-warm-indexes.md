> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 1d. Warm indexes: read them in order, once

> Code at tag [`lesson-1d`](../../../../tree/lesson-1d). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

An index is fast only when its pages are in memory. On a spinning disk a random read costs about
10 ms. One HNSW vector search hops through 800 to 1,400 index pages, each hop a random read when
the cache is cold: 8 to 9 seconds, past our search service's 4-second deadline. Warming the cache
by searching means paying those random reads one search at a time: for a 577 MB index, about 74,000
of them, roughly 12 minutes in which every search fails.

The same pages read *in order* cost almost nothing: a disk that does 10 ms per random page streams
hundreds of MB a second. `pg_prewarm` does exactly that: it reads a whole relation sequentially
into Postgres' `shared_buffers`. Its `autoprewarm` worker saves the list of cached pages every few
minutes and reads them back, in order, when Postgres starts. Two lines of config and one query turn
a 12-minute outage after every restart into a few seconds.

## What was built

- [`src/service/prewarm.ts`](../../../../blob/lesson-1d/src/service/prewarm.ts): `pg_prewarm` on the
  two search indexes, inside a transaction that lifts the service's 4 s `statement_timeout`; one log
  line with pages and time, or the failure's code.
- [`src/service/main.ts`](../../../../blob/lesson-1d/src/service/main.ts): starts it once the service
  is listening, without awaiting it.
- [`drizzle/0002_pg_prewarm.sql`](../../../../blob/lesson-1d/drizzle/0002_pg_prewarm.sql): the
  extension, guarded so a database that can't have it warns instead of failing.
- [`deploy/self-hosted/compose.yaml`](../../../../blob/lesson-1d/deploy/self-hosted/compose.yaml):
  `shared_preload_libraries=pg_prewarm`, `pg_prewarm.autoprewarm=on`.
- PR: see the PR "1d: warm the search indexes on boot".

## What was measured

On a laptop SSD, a throwaway copy of the local corpus (33,604 chunks; the HNSW index 5,344 pages,
the full-text index 1,626), started from `deploy/self-hosted/compose.yaml` itself:

| Step | Index pages in shared buffers | Measured / estimated | How |
|---|---|---|---|
| Fresh start, autoprewarm's list deleted | 0 / 6,970 | measured | `pg_buffercache` |
| Service boot warm-up | 6,970 pages (54.5 MB) in 1,136 ms | measured | the service's log line |
| Database restart, no service | 6,970 / 6,970 (autoprewarm: 7,207 of 7,207 blocks) | measured | `pg_buffercache`, Postgres log |
| Service boot again (already warm) | 6,970 pages in 51 ms | measured | the service's log line |
| Production (self-hosted server, 708 MB, spinning disks) | seconds, not minutes | estimated | not run; the CTO deploys |

What lost: warming by searches (the 12-minute outage above), and a cron job that runs a few searches
(it warms only the pages those searches touch). The service's own warm-up stays even with
autoprewarm on, because autoprewarm has nothing to restore on a fresh volume or after the indexes
are rebuilt.

## Pitfalls

- **The deadline applies to the warm-up too.** The service's pool sends `statement_timeout = 4000`
  at connect. Reading 700 MB from spinning disks takes longer, so the warm-up would be cancelled
  every time. `set local statement_timeout = 0` inside a transaction lifts it for that one
  statement; the test proves it with a 1 ms limit and a held lock.
- **A crash is not a cold start.** A `docker stop` that times out kills Postgres; the WAL replay at
  the next start reads the index pages back in, and the cache looked warm with no warm-up at all.
  A clean shutdown (`checkpoint`, then `docker stop -t 60`) gave the real cold start.
- **`shared_buffers` must be bigger than what you warm.** Prewarm 708 MB into 512 MB and it evicts
  its own first pages.

## Try it

```sh
docker exec <db container> psql -U jobsrag -d jobsrag -c "create extension if not exists pg_buffercache"
pnpm service   # then watch for the "prewarm:" line
```

Count the cached pages of `chunks_embedding_hnsw_idx` in `pg_buffercache` before and after the
line. Then lower `shared_buffers` below the index size, restart, and see how many survive.
