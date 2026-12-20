> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5r. Three searches, one failure: why the match broke while search worked

> Code at tag [`lesson-5r`](../../../../tree/lesson-5r). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A step that fans out into N requests and needs all N to succeed fails much more often than one
request does. If one request succeeds with probability p, all N succeed with probability p^N. At
p = 0.5 and N = 3, that's 12.5 %. Two cheap tools change that: **retry** a request that failed for
a reason that may pass (a timeout, a busy server), and **degrade**: use the requests that did
answer, and say that some didn't. A third rule keeps it fair to the user: when the failure is
ours, don't charge them for it.

There is a second, quieter lesson here. Two paths that look alike ("a search") can have very
different latency when one of them can use a cache and the other is not allowed to.

## What was built

- [`src/lib/llm/match/retrieve.ts`](../../../../blob/lesson-5r/src/lib/llm/match/retrieve.ts): the
  three searches run together. Each one that comes back `unavailable` gets one retry. The
  searches that answered are fused, and a missing query fuses as an empty list. `invalid_input`
  is never retried, because the same request would be refused the same way.
- [`src/lib/limits/rate-limit.ts`](../../../../blob/lesson-5r/src/lib/limits/rate-limit.ts):
  `giveBackAddressSlot` takes one count off the visitor's daily window. It finds that window from
  the take's `resetsAt`, not from "now", so a give-back just after midnight can't touch the new day.
- [`src/lib/llm/match/match.ts`](../../../../blob/lesson-5r/src/lib/llm/match/match.ts): a match
  the search service couldn't serve gives the address its slot back. The site-wide slot and the
  Haiku spend in the ledger stay.
- PR: see the PR for branch `5r-match-search-unavailable` (issue #179).

## What was measured

The diagnosis, from production logs on 2026-12-20 (measured):

| Signal | Value | Source |
|---|---|---|
| The match's three searches | all three `SearchServiceError timeout`, at 5.0 s | Vercel runtime logs, `/api/match`, 00:03:41 and 00:09:43 UTC |
| Time before the searches (profile) | 2.7 s of a 7.7 s request | request id timestamp vs. log time |
| The service's own deadline | 4 s, answered 503 at 4.0–4.7 s | `src/service/server.ts`; service log |
| Searches with a cached query embedding | 3 of 3 answered, 104–146 ms | service log, 00:27 UTC, crawl running |
| Searches that call Voyage (uncached) | 4 of 12 answered (1.5–3.9 s); 8 cut or aborted | same log |

Every CV-derived search is uncached by design (spec §11: nothing derived from a CV is stored). A
home search the CPO had typed before could use the query cache. During the crawl, an uncached
search spent 1.3–4 s embedding and 1–4 s in the `terms` query, so it often missed the service's
4 s deadline, while the cached one answered in about 100 ms.

Not measured: what the retry and the degrade change in production. The fix couldn't be run
against the real service from the build machine (no credentials there, on purpose). If one
uncached search succeeds 1 time in 3, as in the sample above, then without retry or degrade all
three succeed about 4 % of the time (0.33³). With degrade, at least one answers about 70 % of the
time (1 − 0.67³). With degrade and one retry each, about 91 % (1 − 0.67⁶). These are estimates,
and they assume the failures are independent. Under one overloaded server they are not.

What lost: raising the client's 5 s timeout. The service cuts its own work at 4 s, so a longer
client wait only turns a `timeout` into a `server_error 503`. It wins no search.

## Pitfalls

- **"Search works, so search is fine."** The home search and the match search share code, but not
  latency. One may read a cache; the other may not. Compare the cached and uncached paths before
  you trust "it works on the home page".
- **Fusing a partial set without keeping positions.** RRF reports each job's rank per query. Drop
  the failed query from the list and query 3's ranks show up under query 2. Pass an empty list
  instead, and its column stays, all null.
- **A refund that hits the wrong window.** The limiter keys windows by start time. If the give-back
  works out "today" from the clock, a match that starts at 23:59:59 and fails at 00:00:05 gives
  back a slot it never took. Name the window by the take's `resetsAt`.
- **Refunds as an abuse hole.** The slot is kept on failure so a visitor can't make the model fail
  on purpose and try forever. The refund covers only what a visitor can't cause: the service being
  `unavailable`. A filter the search refuses (`invalid_input`) still counts.

## Try it

In `src/lib/llm/match/match.test.ts`, find the `flaky` helper. Change the first test so each query
fails twice instead of once (`flaky(() => 2)`), and run:

```sh
pnpm vitest run src/lib/llm/match/match.test.ts -t "#179"
```

The match now ends `failed` at `search`, and `counted` is false. Then change only one query to fail
twice (`(q) => (q === QUERIES[0] ? 2 : 0)`). The match runs on two lists, and the result's note
says "2 answered, 1 did not after a retry". Which outcome would you rather show a visitor, and what
should the page say about the missing third?
