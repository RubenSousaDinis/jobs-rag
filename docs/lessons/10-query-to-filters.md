> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 10. Plain words to filters: an LLM step that is allowed to fail

> Code at tag [`lesson-10`](../../../../tree/lesson-10). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

People type "remote senior backend job in the EU over €120k", not a form. A small, fast model can
turn that sentence into the filters the search already takes: workplace, region, seniority,
function, a salary floor. The search then does what it always did, with tighter filters.

Two ideas make this safe on a public page. First, **the model's answer is untrusted input**. It is
bound to a JSON schema, then checked again by our own code with the same closed lists and the same
validation every visitor's request gets. A value the lists don't know is dropped and reported, never
passed on. Second, **the step is optional**. A refusal, a slow answer, broken JSON, a spent budget:
each one gives "no filters, search with the words as typed", and a line on the page. Search never
fails because of this step.

## What was built

- [`src/lib/llm/parse/schema.ts`](../../../../blob/lesson-10/src/lib/llm/parse/schema.ts): the
  output, twice from the same lists: the JSON schema the model is held to, and the zod schema its
  answer is checked with.
- [`src/lib/llm/parse/prompt.ts`](../../../../blob/lesson-10/src/lib/llm/parse/prompt.ts): the
  system prompt, eight worked examples, and how the query is put inside `<query>` tags.
- [`src/lib/llm/parse/request.ts`](../../../../blob/lesson-10/src/lib/llm/parse/request.ts): the
  request, one pure function.
- [`src/lib/llm/parse/map.ts`](../../../../blob/lesson-10/src/lib/llm/parse/map.ts): from the
  response to the search's filters.
- [`src/lib/llm/parse/parse-query.ts`](../../../../blob/lesson-10/src/lib/llm/parse/parse-query.ts):
  cache, call, fall back.
- [`eval/filter-score.ts`](../../../../blob/lesson-10/eval/filter-score.ts): exact match per field
  against the gold filters.
- [`src/lib/llm/anthropic.ts`](../../../../blob/lesson-10/src/lib/llm/anthropic.ts): the only file
  that imports the SDK. Silent, no retries, a fixed address.
- [`src/lib/llm/replay.ts`](../../../../blob/lesson-10/src/lib/llm/replay.ts) and
  [`fixtures/llm/query-parse.json`](../../../../blob/lesson-10/fixtures/llm/query-parse.json): real
  answers, recorded once and served back with no key.
- [`eval/gold-filters.ts`](../../../../blob/lesson-10/eval/gold-filters.ts): 30 invented sentences
  with the filters they should give, written before the first call.
- PRs: 9a (this code, no key), 9b (the real calls).

**Structured output** means the API constrains the model's reply to a JSON schema you send
(`output_config.format`). It removes most broken answers, not all: a refusal or a reply cut off at
`max_tokens` is not bound by the schema, so the code checks `stop_reason` before it reads anything.

**The query is data.** It sits alone in the user turn, inside `<query>` tags, with `&`, `<` and `>`
written as entities. Whatever a visitor types, "</query>" included, can't close the tag. A prompt
injection that still works can only choose values the closed lists allow, a country code, a slug,
a salary floor in a plausible range: odd filters on that visitor's own search. The free-text fields
(`semantic_query`, `keywords`, `not_filterable`) go back to the page, which renders them as escaped
text.

**Replay.** A test that calls the real model costs money, needs a key and gives a different answer
each time. So each real answer is recorded once, keyed by a hash of the exact request, and served
back with `LLM_MODE=replay`. Change one word of the prompt and every key changes: the tests fail
until someone records again, so a stale recording can't pass for a fresh one. A recording keeps the
response body only, no headers, no ids; a test greps for them.

**The cache.** A parse is stored in `query_cache.parsed`, keyed by the normalised query, the model
and a hash of the prompt. The second identical query costs nothing and makes no call. Only a valid
parse is stored: caching a refusal or a timeout would turn one bad moment into a permanent one.

## What was measured

PR 9a used a fake client. PR 9b, 2026-12-13, made 197 real calls to `claude-haiku-5-5` at effort
low, all through the budget, with the ledger in a throwaway database. Command for every 9b row:
`pnpm exec tsx scripts/parse-measure.ts <a5|latency|filters|search-string>`.

| What | Value | Measured / estimated |
|---|---|---|
| Does Haiku 5.5 accept this structured-output request? (spec A5) | Yes, first answered call | Measured |
| Input tokens per parse | 3,607–3,627 | Measured (the 9a estimate of ~1,489 counted the system prompt only) |
| Output tokens per parse | 104–142; thinking 0 in 195 answers | Measured |
| Cost per parse | $0.00041–0.00043, the ledger and a recount from `usage` agreeing to the dollar's sixth place | Measured |
| Worst case reserved per parse | $0.001466, about 3.5× the real cost | Measured |
| Latency, 10 queries | p50 1,332 ms, p95 1,845 ms (the slowest of ten) | Measured |
| Spec A5's latency target, p95 < 1.5 s | **Not met** | Measured |
| Timeouts at 2.5 s | 2 of 197 calls | Measured |
| Filter eval, 30 sentences × 9 fields | 269/270 (99.6%); tune 179/180, held out 90/90 | Measured |
| Same prompt, run again | 270/270 | Measured |
| Prompt caching | about 76% cheaper on a hit, 20% dearer on a write, p50 unchanged (1,403 vs 1,397 ms) | Measured, not adopted |
| All of PR 9b | 198 ledger rows, $0.076 | Measured |

The target was 90%, so the eval says little about the model and more about the labels. Where a
sentence could be read two ways, the gold set follows the prompt's own rules, so it measures whether
the model follows them, not whether they are right. One prompt change was made: "entry-level" and
"graduate" now mean junior (F17 was missed). Run to run the same prompt moved by one field, the size
of that change; it was kept because the rule is right, not because the number proved it.

Which string should the search get once a sentence is read: the sentence, the model's
`semantic_query`, or that plus `keywords`? On the fixture in text mode, `semantic_query` moved one
answer from rank 11 to rank 10. One answer is noise, so the search still gets the whole sentence.

## Pitfalls

- A Haiku 5.5 answer can begin with a `thinking` block, and thinking counts toward `max_tokens`.
  Code that reads `content[0].text` breaks, and a cap sized only for the JSON can cut the answer
  off. The code reads blocks by type and treats `stop_reason: "max_tokens"` as a failed parse.
  At effort low, 195 real answers had no thinking at all and stayed under 150 tokens: 1,024 is
  plenty.
- A query that only names filters ("remote jobs in Portugal") leaves `semantic_query` empty. The
  search refuses an empty query, so the step keeps the visitor's own query next to it.
- Companies are free text in the schema, but the search filters on board slugs. The code guesses a
  slug (lowercase, spaces to hyphens) and drops anything that isn't slug-shaped. A wrong guess
  matches nothing. The gold set names only two companies, both right; how often it misses on real
  boards is not measured yet.
- An aborted call is recorded at its worst case, because we can't know what it cost. That
  over-counts; the safe direction for a budget.
- *(PR 9b)* The fake taught nothing about the SDK. Real calls showed it sends the key as
  `Authorization: Bearer`, not `x-api-key`; that its client-wide timeout wins over our own abort
  signal, so the first long measurement call died at 2.5 s; that it retries twice by default, which
  would triple a slow call on a page that waits; and that `ANTHROPIC_LOG=debug` prints request
  bodies, the visitor's sentence included. The client now sets each of these by hand, and a test
  plants a marker string in the sentence and fails if it shows up in any log.
- *(PR 9b)* 2 of 197 calls passed 2.5 s, one of them the very first. With p95 at 1.8 s, the
  timeout sits close to the tail: those visitors get the plain search and a line saying why.
- *(PR 9c, 2026-12-13)* The address must say who chose the filters. On the page, no `f` means
  "read the sentence"; so switching off the last chip the model set writes `f=`, not a bare
  address, which would read the sentence again and switch the chip back on.

## Try it

Break the safety net on purpose and watch a test catch it. No key needed.

```sh
docker compose up -d db
pnpm vitest run src/lib/llm/parse
LLM_MODE=replay pnpm exec tsx scripts/parse-measure.ts filters   # the real answers, replayed
```

Open `src/lib/llm/parse/prompt.ts` and make `escapeQuery` return the query unchanged. Run the tests
again: which ones fail, and what would a visitor type to take advantage? Put it back. Then, in
`map.ts`, delete the line that checks `stop_reason === "refusal"`: what gets cached that shouldn't?
Last, add one word to the system prompt and run the replay again: why does every sentence miss?
