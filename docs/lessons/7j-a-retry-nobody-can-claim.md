> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 7j. A retry nobody can claim

> Code at tag [`lesson-7j`](../../../../tree/lesson-7j). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A search that fails and works a moment later is a good case for one automatic retry. Two questions
make it harder than a loop with a counter. **Who pays?** This site gives each visitor a number of
searches an hour, and a failure on our side shouldn't cost two of them. **Who says it's a retry?** If
the browser does, with a parameter, a header or a cookie, then a script can say it too, on every
request, and the limit is gone.

The idea: the browser says nothing. When a search that paid fails, the server writes down that this
visitor may repeat this search once, for free, within a minute. The next request for the same search
uses that note up. A request is free because of what the server remembers, never because of what it
claims.

## What was built

- [`src/lib/limits/search-retry.ts`](../../../../blob/lesson-7j/src/lib/limits/search-retry.ts): the
  note, a row in the existing `rate_limits` table. `grantRetry` writes it, `takeRetry` spends it in
  one `UPDATE … WHERE count > 0`. A spent row blocks another grant for the rest of its minute.
- [`src/lib/ui/server/run-search.ts`](../../../../blob/lesson-7j/src/lib/ui/server/run-search.ts):
  spend a note, or else take a slot; search; on no answer, offer a retry if this search paid.
- [`src/components/search-state.tsx`](../../../../blob/lesson-7j/src/components/search-state.tsx):
  the browser asks for the same address again, once, and says so on the screen and to a screen reader.
- PR: 7j

The first answer is still the complete failure page. Without JavaScript the visitor gets what they
got before, and "Try again" within the minute is now the free one.

## What was measured

The built app against a small fake search service on the same machine, one run of each.

| Case | Result | Measured / estimated | Command |
|---|---|---|---|
| Service silent once, search from the home page | results after 5.7 s, 1 slot, 2 requests | measured | Playwright on `next start` |
| Service says 503 at 4 s, then answers | results after 5.0 s, 1 slot, 2 requests | measured | same |
| Service always silent | the failure screen after 10.3 s, 1 slot, 2 requests, then nothing more | measured | same |
| The browser's second request is always blocked | the router loads the page again: 2 requests in all, then it stops | measured | same |
| Failure screen visible before "Still trying" | 0 frames after a search from the home page; 58 to 120 ms on a full page load | measured | same |
| A script repeating one failing search 12 times | 11 slots paid | measured | `pnpm vitest run src/app/search/page.retry.test.ts` |
| Looking for a note before every search | 0.10 ms median on a local Postgres with 20,000 rows; the hosted database adds its network round trip | measured locally | a 500-call loop |

What lost:

- **Waiting on the server.** Vercel's free plan allows a function 300 seconds, so the time was there.
  But the visitor would look at one unchanged loading line for up to 10 s, and so would a visitor
  without JavaScript, who today gets an answer after 5.
- **Giving the slot back after a failure.** Less code, and the match page does it. But then failing
  searches are free without end, exactly while the service is struggling.
- **A signed token sent to the browser.** It can't be forged, but it can be sent a hundred times, so
  the server needs a row to remember it was used. With the row, the token adds nothing.

How often the retry saves a real search is not known yet. That's what the log line is for:
`search retry: saved 420 ms` or `search retry: failed again 5011 ms`.

## Pitfalls

- **The timeout that wasn't one.** The task said "retry on a timeout", and the app does time out at
  5 s. But the service gives up at 4 s and answers 503, and the failures reported on the live site
  took 4.3 to 4.7 s. Retrying only the app's own timeout would have passed every test and saved
  almost none of them. Read both ends of a timeout.
- **A counter in the browser is not a guard.** When the second request can't get through, the router
  loads the whole page again and the script's memory is gone. The row in the database is what stops
  a loop there.
- **Memory is per instance.** On serverless, the retry may land on a machine that never saw the first
  request. The sentence's reading is cached in Postgres (`query_cache`), and so is the note. The test
  drops every module between the two requests to prove it, and counts one call to the model.
- **Only a good reading is cached.** If the model failed to read the sentence, a retry would ask it
  again, so that search is not retried.
- **A status inside a busy region.** The page marks `main` as `aria-busy` while it loads, which lets a
  screen reader hold back what changes inside. The announcement sits outside it, in an element that
  is there, empty, from the start.

![The page while it asks once more, at 360 px](images/7j-retrying-360-light.png)

## Try it

Weaken the guard and see who notices. In `src/lib/limits/search-retry.ts`, change `set count = 0` to
`set count = count`, so that a note is never used up.

```sh
pnpm vitest run src/app/search/page.retry.test.ts src/lib/limits/search-retry.test.ts
```

Three tests fail. Find the one that describes the script, and work out how many searches an hour that
script would now get from one paid slot.
