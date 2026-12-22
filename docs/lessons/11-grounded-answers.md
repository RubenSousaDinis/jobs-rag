> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

> Measured against the real models in PR 10b (2026-12-14): 12 matches on five synthetic CVs, on the
> fixture corpus, words-only search.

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

> **2026-12-22, PR 5z:** in that race the address now gets its slot back, and the outcome says
> `counted: false`. It says true only if giving the slot back fails. See
> [lesson 5z](5z-whose-fault-is-a-failure.md).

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

**Real calls (PR 10b, measured).** Five matches, one per synthetic CV in
[`fixtures/cv/`](../../fixtures/cv/), through `scripts/match-measure.ts`: the page's own client, the
ledger, the fixture corpus, search by words only. Cost is the list price of each call's `usage`,
which the ledger matched to the cent once the bug below was fixed.

| CV | Answer tokens in / out | Cost | Profile | Answer | Total |
|---|---|---|---|---|---|
| Backend engineer, payments | 9,727 / 2,356 | $0.086 | 2.9 s | 18.4 s | 21.4 s |
| Gameplay programmer | 9,168 / 1,410 | $0.065 | 4.3 s | 11.1 s | 15.4 s |
| Physical therapist | 9,123 / 1,492 | $0.067 | 2.1 s | 11.5 s | 13.6 s |
| Product designer, in Portuguese | 8,610 / 1,585 | $0.066 | 2.1 s | 12.5 s | 14.7 s |
| Cellist (fits nothing in the corpus) | 6,885 / 935 | $0.047 | 1.8 s | 8.9 s | 10.8 s |

- Spec A6 asks for at most $0.12 and 20 s for eight jobs. All five cost less than $0.12. One of the
  five took longer than 20 s. The answer is most of the wait, and it grows with the output.
- Thinking was rare at effort `low`:
  - 2 of the 12 answers thought, for 34 and 299 tokens;
  - 2 of the 12 profiles thought, for 590 and 727 tokens, and those were the two slow ones (4.3 s and
    5.5 s, against about 2 s).
- No call was refused, and no fallback ran.
- **The format held.** The 12 matches had 96 sections, and every one parsed:
  - verdicts: 61 "no fit", 13 stretch, 12 possible, 10 strong;
  - no section had text before "Reasons:", and each "no fit" was one line in `notes`;
  - no citation was dropped, and in the five plain runs every reason line was cited.
  - Some "no fit" lines were uncited. The format asks for no citation there.
- The Portuguese CV got its answer in Portuguese. The cited words stayed in the ad's language.
- The CV that fits nothing got eight "no fit" sections, each saying why. None was a stretch dressed
  as a fit.
- **Citations are long.** The median cited text was 673 to 927 characters: a whole passage, because
  a passage is one block. With each sentence as its own block (experiment A, three runs), the median
  was 112 to 131 characters. Every section still parsed. The input grew by about 1,300 to 2,400
  tokens, and the cost by $0.01.
- **Labelled reasons.** Experiment B wrote reasons as "CV: … Job: …" (three runs). All 30 reason
  lines came back labelled, in order, and every section parsed.

**The ledger priced every real answer at its worst case.** With the fallback beta on, the API
reports `usage.iterations` even when no fallback ran. That was one entry, `{ type: "message",
model: null, … }`. The budget priced iterations by their model, found no price for `null`, and kept
the reservation: $0.596 for an answer that cost $0.086. At that rate the $2 day closes after three
matches. No fake had a null model, because the fakes were written from the docs. The compiler found
the type a few minutes before the real call showed it: the SDK's `BetaMessage` did not fit the
hand-written response type. Now a "message" iteration with no model is priced at the request's model,
unless the response names a different priced model. Anything else with no model keeps the worst
case.

What the tests measure (`pnpm exec vitest run src/lib/llm/match`, **measured**):

| Request | Worst case reserved |
|---|---|
| Profile, longest CV | $0.0074 |
| Answer, 8 jobs × 3 passages of 600 characters, a 6,000-character CV | $0.60 |
| Answer, 8 jobs × 3 passages of 1,500 characters, a 15,000-character CV | $0.88 |
| The same, with a CV of 15,000 `<` characters (each escaped to `&lt;`) | $1.28 |

A real answer cost $0.047 to $0.087 (**measured**, above). The recorded request reserved $0.605,
seven to thirteen times that, for three reasons:
- the bound counts every byte of the request as a token: 27,239 against the 9,994 really sent;
- it counts every output token up to `max_tokens`: 8,000 against at most 2,356 used;
- it adds a fallback attempt on top.

So the $2 day allows about 20 matches with reasons at the measured cost (about $0.07 each), or about 11 with
15,000-character CVs. Only three answers can be in flight at once.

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
- **A fake written from the docs agrees with the docs, not with the API** *(PR 10b)*. Every fake
  response named its model in `usage.iterations`. The real API sends `model: null` on the only
  attempt, and the budget charged seven times the price. Check the SDK's own response type against
  yours with the compiler. Then compare the ledger with the list price of the first real call before
  making a second one.
- **The beta namespace has no URL of its own** *(PR 10b)*. SDK 1.20 posts `beta.messages.create` to
  `/v1/messages`, the same path as the plain call. Only the `anthropic-beta` header and the body tell
  the two apart, so a test of "it went through the beta namespace" checks the header.

## Try it

```sh
pnpm exec vitest run src/lib/llm/match
pnpm exec vitest run src/lib/ui/server/match-route.test.ts   # the route, the stream, a visitor who leaves
```

No keys needed: every test runs on a fake client and the synthetic fixture corpus. One real match is
recorded in `fixtures/llm/cv-match.json`: the CV `fixtures/cv/backend-payments.txt`, on the fixture
corpus, with words-only search. `LLM_MODE=replay` replays it with no key, and a test runs it on a
fresh build of the database. A request that differs by one byte misses, which is why the text search
breaks ties by the chunk's place in its ad and not by chunk id (PR 5f).

With a key, the measurement (it spends money; see the script's header):

```sh
DATABASE_URL=postgres://…/postgres pnpm exec tsx scripts/match-measure.ts setup
DATABASE_URL=postgres://…/<the name it prints> pnpm exec tsx --env-file=.env scripts/match-measure.ts run backend-payments
```
