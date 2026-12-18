> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5l. Measure the search where it runs

> Code at tag [`lesson-5l`](../../../../tree/lesson-5l). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Every latency number so far came from a laptop: the pilot corpus, a 504k-row stand-in, or an
estimate scaled by "the server reads a row about 3× slower". Two open questions can't be answered that
way. Issue #121 says the CV match's text side took 2.0 s on the server; issue #130 guesses that the
country and region filters read each row's TOAST-stored values one by one there, for anything from
13 to 90 s. An estimate with a 7× range is a guess, and fixing a guess is how you spend a week on the
wrong stage.

The idea is simple: run the real search, on the real data, on the real machine, and print where the
time goes. Three things make that safe and honest:

1. **Same code path.** Not a copy of the SQL. The same `search()`, the same connection settings, the
   same embedder the service uses. A look-alike measures the look-alike.
2. **Can't write.** The bench points at the production corpus. Read-only is enforced by Postgres,
   not promised by the code.
3. **Says nothing private.** It runs in an ops script whose output the CEO reads on a phone. No
   database address, no environment values, no results.

## What was built

- [`scripts/search-bench-live.ts`](../../../../blob/lesson-5l/scripts/search-bench-live.ts):
  `pnpm search:bench --live`. 27 searches in three groups: 6 plain ones, the 15 CV-style ones from
  PR 5k, and 6 new ones with a country or region filter. One warm-up pass, then a timed pass with one
  line per search (the service's own stage line), p50/p95/max per group, `EXPLAIN (ANALYZE, BUFFERS)`
  of the slowest filtered search's text side and count, and the Voyage tokens spent.
- [`scripts/search-bench-geo-queries.ts`](../../../../blob/lesson-5l/scripts/search-bench-geo-queries.ts):
  the six synthetic location-filtered searches.
- [`src/service/main.ts`](../../../../blob/lesson-5l/src/service/main.ts): `connectLikeService`,
  the service's pool settings pulled into one function that both the service and the bench call.
- [`src/lib/db/client.ts`](../../../../blob/lesson-5l/src/lib/db/client.ts): a `readOnly` option
  that sends `default_transaction_read_only=on` at connection start.
- [`src/lib/rag/search.ts`](../../../../blob/lesson-5l/src/lib/rag/search.ts): `explainCountJobs`,
  sharing the count stage's statement with `countJobs` instead of copying it.
- On the server: `bench) dc run --rm service pnpm search:bench --live ;;` in the ops script, a fresh
  container from the service's image with the service's environment.

## What was measured

Locally only, so far: the server run is what this PR exists for, and it happens after the merge.

| Run | Group | Total p50 / p95 / max | Text p50 / p95 | Measured / estimated | Command |
|---|---|---|---|---|---|
| Fixture corpus (199 jobs, 1,561 chunks), no Voyage key: text only | plain | 3 / 8 / 8 ms | 2 / 7 ms | measured | `pnpm search:bench --live` |
| same | CV | 9 / 12 / 12 ms | 7 / 11 ms | measured | same |
| same | geo | 5 / 12 / 12 ms | 3 / 11 ms | measured | same |
| Same corpus, stand-in query vectors: hybrid | CV | 10 / 14 / 14 ms | 8 / 12 ms | measured | throwaway harness calling `runLiveBench` |
| Voyage tokens per real run | | under 1k | | estimated: 54 embeds of 3–20 words; the run prints the real count | |

These numbers say the bench works, not how fast production is. At 1,561 chunks everything sits in
memory and every stage is a few milliseconds. The server has ~300× the rows and a disk that reads a
random row about 3× slower than a laptop SSD.

## Pitfalls

- **Settings live in two places.** The service sets some things per connection (statement timeout,
  pool size) and `search()` sets others per transaction (`plan_cache_mode`, `enable_seqscan` in
  `textSettings`). Calling `search()` gets the second set for free. The first set would have been
  copied into the bench by hand, and drifted the first time someone changed the service. One
  function, two callers.
- **The service's 4 s limit hides the answer.** At the service's statement timeout, a 13 s text side
  is a cancelled query and a 503, not a number. The bench raises the limit to 120 s and changes
  nothing else.
- **Error messages leak.** A connection error's message names the host. The live mode prints only
  the error's code (`live bench failed: CONNECT_TIMEOUT`), as the service's logs do.
- **Read-only has to be tested by trying to write.** A test inserts through the bench's connection
  and expects SQLSTATE 25006. With the parameter removed, the insert succeeds and the test fails:
  checked by hand before merging.
- **A fresh container isn't the service.** It has no boot prewarm and an empty catalog cache. The
  database's buffer cache is shared, though, so the warm-up pass is printed next to the timed pass:
  if they differ a lot, the first pass read from disk.

## Try it

Run the bench twice against your local database, once right after restarting Postgres and once
again straight after.

```sh
docker compose restart db && pnpm search:bench --live | head -3
pnpm search:bench --live | head -3
```

Compare the warm-up line of the first run with the second. The gap is what a cold buffer cache
costs. Then read the text side's `EXPLAIN` and find the `Buffers: shared read=` lines: those pages
came from disk, and on the server each one is a slow random read.
