> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

> **Incomplete (PR 9a).** Built and tested with a fake client; no real call has been made yet. Every
> place marked **[9b]** waits for PR 9b, which runs the real model. Untagged until then.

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
- PRs: 9a (this code, no key), 9b (the real calls) **[9b]**.

**Structured output** means the API constrains the model's reply to a JSON schema you send
(`output_config.format`). It removes most broken answers, not all: a refusal or a reply cut off at
`max_tokens` is not bound by the schema, so the code checks `stop_reason` before it reads anything.

**The query is data.** It sits alone in the user turn, inside `<query>` tags, with `&`, `<` and `>`
written as entities. Whatever a visitor types, "</query>" included, can't close the tag. A prompt
injection that still works can only choose values the closed lists allow, a country code, a slug,
a salary floor in a plausible range: odd filters on that visitor's own search. The free-text fields
(`semantic_query`, `keywords`, `not_filterable`) go back to the page, which renders them as escaped
text.

**The cache.** A parse is stored in `query_cache.parsed`, keyed by the normalised query, the model
and a hash of the prompt. The second identical query costs nothing and makes no call. Only a valid
parse is stored: caching a refusal or a timeout would turn one bad moment into a permanent one.

## What was measured

PR 9a, 2026-12-13, local Docker Postgres, fake client. No API call.

| What | Value | Measured / estimated | Command |
|---|---|---|---|
| System prompt length | 5,955 characters, ~1,489 tokens | Estimated (4 characters per token) | `pnpm vitest run src/lib/llm/parse/request.test.ts` |
| Worst case reserved for one parse, typical query | $0.001466 | Measured, `planCall` | same |
| Worst case, longest accepted query (2,000 `<`) | $0.002261 | Measured, `planCall` | same |
| Ledger row for a parse aborted at 2.5 s | outcome `error`, $0.001462, 0 tokens | Measured | `pnpm vitest run src/lib/llm/parse/parse-query.test.ts` |
| Second identical query | 0 calls, 0 `llm_usage` rows | Measured | same |
| Real tokens and cost per parse | **[9b]** | | |
| Latency, p50 and p95 over 10 real queries | **[9b]** | | |
| Filter eval, exact match per field on the 6 filter-heavy gold queries | **[9b]** (target ≥ 90%, not a gate) | | |
| Does Haiku 5.5 accept this structured-output request? (spec A5) | **[9b]** | | |

## Pitfalls

- A Haiku 5.5 answer can begin with a `thinking` block, and thinking counts toward `max_tokens`.
  Code that reads `content[0].text` breaks, and a cap sized only for the JSON can cut the answer
  off. The code reads blocks by type and treats `stop_reason: "max_tokens"` as a failed parse.
  Whether 1,024 tokens is enough at low effort is **[9b]**.
- A query that only names filters ("remote jobs in Portugal") leaves `semantic_query` empty. The
  search refuses an empty query, so the step keeps the visitor's own query next to it.
- Companies are free text in the schema, but the search filters on board slugs. The code guesses a
  slug (lowercase, spaces to hyphens) and drops anything that isn't slug-shaped. A wrong guess
  matches nothing. **[9b]**: how often that happens.
- An aborted call is recorded at its worst case, because we can't know what it cost. That
  over-counts; the safe direction for a budget.
- *(PR 9c, 2026-12-13)* The address must say who chose the filters. On the page, no `f` means
  "read the sentence"; so switching off the last chip the model set writes `f=`, not a bare
  address, which would read the sentence again and switch the chip back on.

## Try it

Break the safety net on purpose and watch a test catch it. No key needed.

```sh
docker compose up -d db
pnpm vitest run src/lib/llm/parse
```

Open `src/lib/llm/parse/prompt.ts` and make `escapeQuery` return the query unchanged. Run the tests
again: which ones fail, and what would a visitor type to take advantage? Put it back. Then, in
`map.ts`, delete the line that checks `stop_reason === "refusal"`: what gets cached that shouldn't?
