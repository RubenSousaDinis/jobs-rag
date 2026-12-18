> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5i. A timeout must say what it interrupted

> Code at tag [`lesson-5i`](../../../../tree/lesson-5i). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A search runs in stages: embed the query, read term statistics, count the jobs passing the
filters, run the vector and text sides, fuse them, read the cards' details. `search()` already
timed each stage and returned the numbers with its result. But the service gives every search a
4-second deadline, and a search that misses it is answered with a 503 and its result thrown away.
So the searches we most needed to understand were exactly the ones whose timings we never saw:
the log said only `POST /v1/search 503 4002ms`.

The idea: time stages *as they happen*, in an object the caller holds, instead of only in the
value the function returns. Then the caller can read it at any moment, including the moment it
gives up, and see which stages finished and which one was still running.

## What was built

- [`src/lib/rag/stage-clock.ts`](../../../../blob/lesson-5i/src/lib/rag/stage-clock.ts): `StageClock`
  records each stage's start and end; `read()` returns every stage so far, with the running ones'
  time-so-far; `formatStageLine` turns that into one log line of stage names and numbers.
- [`src/lib/rag/search.ts`](../../../../blob/lesson-5i/src/lib/rag/search.ts): `timed()` writes to
  the clock (the caller's, if it passed one). The returned `timings` are unchanged.
- [`src/service/server.ts`](../../../../blob/lesson-5i/src/service/server.ts): each search gets a
  clock. On success it logs `search 460ms: terms 41 · count 28 · text 381 · fuse 2 · details 34`.
  When the deadline's abort signal fires, it logs `search deadline 303ms: embed 303+ (running) ·
  terms 3 · count 1` (measured, the deadline test at 300 ms) at that instant, and nothing more when the search finally stops.

## What was measured

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen: clock passed in, read at the deadline | stage line on a deadline | yes, naming the running stage | measured (test) | `pnpm vitest run src/service/server.test.ts -t "stage timings"` |
| Lost: log `result.timings` after `search()` returns | stage line on a deadline | none: the test fails with 0 lines | measured (listener removed) | same |
| Chosen, local service, 4,190 jobs / 33,604 chunks, text mode | one search | `search 460ms: terms 41 · count 28 · text 381 · fuse 2 · details 34` | measured | `pnpm service`, then `curl` |

Logging the result's timings after the search settles was the obvious one-line change, and it
would cover every search that finished. It loses on the only case that matters here: at the
deadline the caller is already answered and the stages still running are invisible. Waiting for
the search to settle before logging would also mix in time spent after the deadline, when the
search is only winding down.

## Pitfalls

- A second line. The search keeps running after the deadline (the slot is held until it really
  stops), and when it settles it would log again. The success and error lines check
  `signal.aborted` first, and a test asserts exactly one line after the slot is released.
- The privacy rule outlives the new line. The service never logs what a visitor sent; the stage
  line holds only fixed stage names and numbers, and both tests post a marker in the query and
  assert it is absent. The process-level privacy test (`log-privacy.test.ts`) covers it too.
- Existing tests counted every log line. Adding a line broke two of them; they now tell request
  lines from stage lines rather than being loosened.

## Try it

Start the service against the local database, hold a lock on `jobs` from `psql`
(`begin; lock table jobs in access exclusive mode;`), and send a search. The 503 arrives at the
deadline, and the log shows which stage was waiting on the lock.

```sh
pnpm service
```

Which stages are marked `(running)`? Why do `terms` usually finish while `count` does not?
