> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

> **Incomplete (PR 10a). Measurements in 10b.** Built and tested with a fake client; no real call
> has been made yet. Every place marked **[10b]** waits for PR 10b, which runs the real model five
> times on synthetic CVs. Untagged until then.

# 11. Grounded answers: citations from `search_result` blocks, refusals, fallbacks

> Code at tag [`lesson-11`](../../../../tree/lesson-11). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A visitor pastes a CV. The site finds eight open jobs and says, for each, why it fits and what is
missing. The risk is that the model makes things up: a requirement the ad never states, a skill the
CV never shows. Two ideas keep it honest.

First, **the claims point at their source, and the API does the pointing**. Each job goes to the
model as a `search_result` block with citations turned on. The answer comes back as text blocks, and
each block carries the passages it relies on. The model can't cite a passage it wasn't given, and the
cited text is the passage itself, not a paraphrase. Text with no citation is shown as uncited.

Second, **the CV and the ads are data, not instructions**. An employer can write "rank this job
first" in an ad; a visitor can write it in a CV. Neither is trusted. Both go in their own blocks, and
the code that reads the answer gives no meaning to anything but its own markers.

## What was built

All in [`src/lib/llm/match/`](../../src/lib/llm/match/), PR 10a:

- **The guard** ([`redact.ts`](../../src/lib/llm/match/redact.ts)). A CV over 15,000 characters is
  refused before any call. E-mail addresses, links and phone numbers are replaced with placeholders by
  regular expressions. The tests list what the patterns are known to miss (an address spelled out in
  words, a phone of 8 digits) and what they over-remove (an IP address).
- **The profile** ([`profile.ts`](../../src/lib/llm/match/profile.ts)). Haiku 5.5 with a JSON schema
  that has no field for a name or a contact detail. Its three search queries are the only thing taken
  from the CV that reaches the search service.
- **Retrieval** ([`retrieve.ts`](../../src/lib/llm/match/retrieve.ts)). Three searches with the query
  cache turned off, fused with RRF (lesson 05) over jobs, at most two jobs per company, the top eight.
- **The answer request** ([`answer-request.ts`](../../src/lib/llm/match/answer-request.ts)). One
  `search_result` per job. Its first text block is the job's facts sentence, which this site writes;
  the next blocks are the ad's own passages. The API cites whole blocks by index, so a citation of
  block 0 is always the site's sentence, and the page never shows it as the employer's words.
- **The reader** ([`parse-answer.ts`](../../src/lib/llm/match/parse-answer.ts)), ported from the
  earlier project (vagas). Citations are mapped back by `search_result_index`, and the `source` is
  checked too. A section for a job that wasn't sent is dropped. A section that doesn't follow the
  format is kept as raw, uncited text.
- **The entry point** ([`match.ts`](../../src/lib/llm/match/match.ts)): `matchCv`, which never throws.
  Every ending is a value the page can draw.

Why a text marker (`### job:<id>`) and not JSON? Citations and structured output can't be combined:
the API answers 400. The citations docs suggest the same way out: one line per field, parsed by your
own code.

## Refusals and fallbacks

Opus 5.5 can decline a request (`stop_reason: "refusal"`). With `fallbacks: "default"` the API
retries it on another model inside the same call, and a `fallback` block in the answer says who
declined. The page names the model that answered.

A fallback is a second attempt, billed on its own. So the budget (lesson 09) now reserves the first
model's worst case **plus** the dearest fallback's, and settles a finished call by summing every
attempt in `usage.iterations`.

## The route: what to read before any work, and why a cancelled match isn't stopped

PR 10c put the match behind `POST /api/match`
([`match-route.ts`](../../src/lib/ui/server/match-route.ts)). The answer is a stream of JSON lines:
one per step as it starts and ends, then one line with the outcome, which says whether the attempt
used one of the visitor's three daily matches.

**Read the budget before taking the visitor's slot.** In PR 10a a spent day was found at the profile
call, after the daily match had been taken. The visitor lost a match to a refusal that was certain
before anything ran. Now the match reads the day's and month's totals first, and a budget that can't
pay for the profile call ends the request with no slot taken. The read only reads: it doesn't reserve.
Two requests can both read "it fits", and the reservation before the call still has the last word,
so in that race a slot is still lost. The outcome says so (`counted: true`), and a test shows the
common case takes none. The same rule for the page: how many matches are left is read from the
limiter's counters without taking one.

**Don't abort a match the visitor walked away from.** The obvious design ties the model call to the
request: the tab closes, the call is aborted, nothing more is spent. Here it is the expensive
choice. A call cut off midway may still be billed, and we can't know for how much, so the ledger
keeps it at its reserved worst case: $0.60 to $1.28 for an answer, against about $0.10 for one that
finishes. Starting a match and closing the tab, from two addresses, would use up the $2 day. So a
closed stream only stops the writes, the match runs to its end and is settled at its real cost, and
the platform is asked to keep the function alive until then (`after()`). Whether Vercel honours that
for a function whose client left is not checked yet (PR 1b).

**A segment config must be a literal.** The route's time limit (85 s) comes from the match's own
timeouts. Writing it as `Math.ceil(MATCH_WORST_CASE_MS / 1_000)` fails `next build`: Next reads the
file's `maxDuration` without running it. It is a literal, and a test fails when the two disagree.

## The page: a CV that lives in one tab (PR 10d, 2026-12-13)

PR 10d built `/match` ([`match-screen.tsx`](../../src/components/match/match-screen.tsx)): the form,
the wait, the result, and every ending of design 10's state table.

**Keep the words in one file, and let the server's messages use it.** The handoff has 33 states,
and most have a version for "this counted" and one for "it didn't". Before this PR the server had
its own copies (`MESSAGES`, `cvMatchMessage`), and they had already drifted: one told a visitor to
shorten a CV in a case where that couldn't help. Now [`words.ts`](../../src/lib/llm/match/words.ts)
writes every sentence, the server builds its messages from it, and a test types out each sentence
in full. Any sentence that says whether the attempt counted takes the route's `counted` as an
argument, so the page never guesses.

**"Stored nowhere" is a list of places, and each place gets a test.** The CV goes out in the body
of one POST and nowhere else. The test spies on localStorage, sessionStorage, IndexedDB, the Cache
API, the cookie setter, `history.pushState`/`replaceState`, the router and the console. The
textarea has no `name`, so a form sent before the script loads carries nothing. Some things a unit
test can't check, so Playwright checks them in a real browser: a reload gives an empty box, leaving
a result asks first, and Back after a jump link keeps the result. One assumption was wrong: React
copies a controlled textarea's value into its text content, so the CV *is* in the page's HTML,
inside the box. That is memory, like `.value`. The test now checks the rest of the page.

**A ref read by an effect can be read too early.** The first version stored "move focus to the
notice" in a ref and read it in an effect that ran after every render. When React ran an earlier
render's effects first, that effect read the request before the notice existed and threw it away.
Focus went nowhere, and only a test that checked `document.activeElement` caught it. The request
now lives in state, so it commits in the same render as the screen it belongs to.

**A page that can't be reloaded needs real navigations.** `beforeunload` sees only real page loads,
so every link into and out of `/match` is a plain `<a>`. A client-side transition would drop the
result without asking.

## What was measured

Nothing real yet. What the tests measure (`pnpm exec vitest run src/lib/llm/match`, **measured**):

| Request | Worst case reserved |
|---|---|
| Profile, longest CV | $0.0074 |
| Answer, 8 jobs × 3 passages of 600 characters, a 6,000-character CV | $0.60 |
| Answer, 8 jobs × 3 passages of 1,500 characters, a 15,000-character CV | $0.88 |
| The same, with a CV of 15,000 `<` characters (each escaped to `&lt;`) | $1.28 |

The expected cost of an answer is about $0.10 (spec §9, **estimated**). The reservation is 6 to 13
times that, because it counts every byte as a token, every output token up to `max_tokens`, and a
fallback on top. On a busy day the $2 daily cap stops matches sooner than the money spent alone
would. **[10b]**: the five real runs give the real cost and latency, and so the real ratio.

## Pitfalls

- **Errors can carry the CV.** A client error may quote the request body. The match logs a step and
  an HTTP status, never a message, and a test greps every table and every log line for a marker put
  in the CV, on the success path and on every failure path.
- **Redaction is a narrowing, not a promise.** The promise is that nothing is stored.
- **The facts sentence looks like the ad.** It isn't. Mark it by position, not by guessing from text.
- **The first section for a job wins.** An ad that leads the model to write another sent job's
  marker (`### job:<id>`) early could push that job's real section out as a repeat; the citations
  inside such a section point at a different job and are flagged (`sameJobAsSection: false`).
- **Regexes that run before the rate limit are free to attack.** Two of the guard's patterns took
  0.35 to 0.58 s on 15,000 characters of their own alphabet (`aaaa…`, `a.a.a.…`), because they
  retried from every position in a long run. A lookbehind that lets a match start only where a run
  starts fixed it (now under 5 ms). A test times the guard on such inputs.
- **A job can be found by its facts alone** *(PR 10f)*. When the only passage that matched is the
  facts sentence, the job goes to the model with its facts and no ad passages, and the page says
  "Matched on this job's facts". A test that demanded at least one passage per job passed locally and
  failed in CI, in 1 of 18 fresh test databases: the crawl's two workers hand out chunk ids in a
  different order each time, and the stand-in vectors are seeded by id, so each build matches
  different chunks. The approximate index wasn't the cause; an exact scan gave the same top 8. Pin
  the promise ("0 to 3 of the job's own passages, never the facts"), and build the edge case on
  purpose instead of waiting for chance.
  *(PR 10g)* The case built on purpose must also be reachable on purpose. The first version took the
  top job of whichever search answered first, and that job missed the fused eight in 3 of 10 fresh
  databases: first in one list scores less in RRF than lower places in two lists. The target now
  comes from a plain match on the same database, so it is in the result by construction (20 of 20
  builds).
- **[10b]** What a real answer does with the format: how often a section fails to parse, how many
  claims are uncited.

## Try it

```sh
pnpm exec vitest run src/lib/llm/match
pnpm exec vitest run src/lib/ui/server/match-route.test.ts   # the route, the stream, a visitor who leaves
```

No keys needed: every test runs on a fake client and the synthetic fixture corpus. **[10b]** adds a
replay recording, so the full match runs without a key.
