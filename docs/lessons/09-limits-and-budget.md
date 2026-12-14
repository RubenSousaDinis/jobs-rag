> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 09. A public LLM endpoint: rate limits, budgets, what to do when the money runs out

> Code at tag [`lesson-09`](../../../../tree/lesson-09). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A public page that calls an LLM spends money every time someone presses Enter. Anyone can press
it, including a script that never stops. Two separate controls keep that safe. A **rate limit**
counts requests per visitor and in total, and refuses the request that goes over. A **budget**
counts dollars, and refuses the call that could go over. They are separate because they fail
differently: a rate limit can be right and the bill still too high (an expensive prompt), and the
budget can be fine while one visitor takes every slot.

The idea that makes the budget hold is the **reservation**. Before a call is sent, we write down
the most it could cost (from its input size and `max_tokens`). After the call, we replace that with
what it really cost. The check counts reservations too, so ten calls that arrive at once can't all
read "there is money left" and all spend it.

A refusal is not an error. It is a normal answer, returned as data, and the page decides what to
show instead.

## What was built

- [`src/lib/limits/rules.ts`](../../../../blob/lesson-09/src/lib/limits/rules.ts): the limits as
  data (spec §11 plus a search limit) and the fixed-window arithmetic.
- [`src/lib/limits/rate-limit.ts`](../../../../blob/lesson-09/src/lib/limits/rate-limit.ts): one
  `insert ... on conflict do update ... where count < max` per window, all windows in one
  transaction.
- [`src/lib/limits/ip-hash.ts`](../../../../blob/lesson-09/src/lib/limits/ip-hash.ts): the IP
  becomes an HMAC whose key changes every UTC day, so hashes can't be joined across days.
- [`src/lib/llm/prices.ts`](../../../../blob/lesson-09/src/lib/llm/prices.ts): the price table,
  the real cost of a call, and its worst case.
- [`src/lib/llm/budget.ts`](../../../../blob/lesson-09/src/lib/llm/budget.ts): `callClaude`, the
  only way to reach Anthropic: reserve, send, settle.
- [`src/lib/limits/messages.ts`](../../../../blob/lesson-09/src/lib/limits/messages.ts): what the
  page says and still does for each refusal.
- [`eslint.config.mjs`](../../../../blob/lesson-09/eslint.config.mjs): importing the Anthropic SDK
  anywhere else fails lint.
- PR: PR 8.

A **fixed window** is a counter for a period that starts at a round time: an hour window starts on
the hour, a day window at 00:00 UTC. It is one row per key per window. Its known weakness: a client
can use its 30 at 10:59 and 30 more at 11:00. We accept that, because the budget caps the money
separately.

The rate limit needs no lock. Postgres locks the row it updates and checks `count < max` again on
the newest version, so concurrent requests queue on that row. The budget needs one: its check is a
`sum` over many rows, and two transactions can read the same sum. A transaction-scoped advisory
lock (`pg_advisory_xact_lock`) makes reservations take turns. It is released at commit, so it works
behind a connection pooler.

## What was measured

All on 2026-12-12, local Docker Postgres 17, with a fake Anthropic client. No API call was made.

| What | Value | Measured / estimated |
|---|---|---|
| 20 concurrent requests for the last rate-limit slot, 25 rounds, 3 cases | 1 winner in every round | Measured, `pnpm vitest run src/lib/limits/rate-limit.test.ts` |
| Same, with the check written as "select count, then increment" | 49 slots taken out of 30 | Measured (deliberate mutation) |
| 20 concurrent LLM calls when one fits, 25 rounds, 4 runs | 1 sent in every round | Measured, `pnpm vitest run src/lib/llm/budget.test.ts` |
| Same, with the advisory lock removed | 20 sent in 24 of 25 rounds | Measured (deliberate mutation) |
| Budget `sum` over a year of rows at the global limits (569,400 rows, 111 MB), no index | 17.5 ms | Measured, `explain analyze` |
| Worst case of a query parse (Haiku 5.5, `max_tokens` 1,024, short query) | ~$0.0006 | Measured, `planCall` |
| Real cost of that parse at 800 tokens in, 300 out | $0.000230 | Calculated from the price table |
| Worst case of a CV-answer-sized call (Opus 5.5, ~31k-token bound, 4,000 out) | ~$0.20 | Measured, `planCall` |

What lost:

- **Checking only what was already spent.** It passes every test that sends one call at a time.
  The mutation row above shows what it does under load.
- **Counting dollars in a second counter table.** It would need its own atomic update and would
  drift from `llm_usage`. The ledger is `llm_usage` itself.

## Pitfalls

- The first database run failed every test. The connection passes timestamps through drizzle's
  serialiser, which rejects a `Date` in a raw query. The crawl had met this already (PR 3). Worse,
  the limiter caught the error and returned `unavailable`, which is correct (fail closed) but
  silent: a bug looked exactly like an outage. Now every error behind a refusal is reported.
- The SDK retries timeouts twice by default. A timed-out call may still be billed, so a retry can
  cost twice under one reservation. `callClaude` sends every request with `maxRetries: 0`.
- One IPv6 home or cloud machine usually owns a whole /64 network, 2^64 addresses. Counting per
  address would give it unlimited requests, so IPv6 is counted per /64.
- The IP hash changes at 00:00 UTC, so an hourly window that spans midnight starts again from zero.
  One visitor can get up to 30 extra parses once a day. Accepted.
- A worst case is much bigger than a typical cost (the CV answer: ~$0.20 reserved for ~$0.10
  spent). Near the daily cap, the last ~$0.20 of the day can't start a CV match.

## Saying what the ledger keeps (PR 12b, 2026-12-13)

The ledger and the limiter store things about visitors, so the site has to say what they store.
`/about` lists it in six rows. The rule for those rows: they must say no less than the code stores.
A sentence you can compare with the spec is not enough. You have to compare it with the INSERT.

The design handoff said `llm_usage` keeps the time of each model call "to the second". It went
through two rounds of review. Then someone read `reserve` in `budget.ts`, which writes
`new Date(nowMs).toISOString()` into a `timestamptz`. That is a millisecond. The same reading
found that "the counts for the daily limits" was wrong too: `rules.ts` has hourly per-address
windows for search and for reading a search, and a daily one only for the CV match. Both sentences
now say what the code does ("to the millisecond", "the rate limits"), and a test pins each one.
That test does not prove the sentence is true. It does make the sentence fail loudly when someone
edits it, and each test names the line of code the sentence depends on.

One sentence can be tied to the code directly. The crawler's paragraph on `/about` has two forms:
"names itself" today, and "names itself and this page" once its User-Agent carries the address.
The page doesn't use a boolean someone has to remember to flip. It reads the crawler's own
constant: `CRAWLER_NAMES_ABOUT = USER_AGENT.includes("/about")` (`src/lib/ui/site-facts.ts`).
When PR 13 adds the address to the User-Agent, the page changes without anyone editing it.

## A budget the runs share: the Voyage ceiling (PR 11a, 2026-12-14)

The embedding tokens are a budget too, with no money behind it: 200 M free tokens, once, and the
team stops at 150 M. Every run that can call Voyage already had its own cap (`--max-tokens`). That
caps one run. A daily crawl with a small cap still spends the whole allowance if it runs on enough
days. So a run that would embed now reads `sum(crawl_runs.embed_tokens)` and lowers its own cap to
what is left under `VOYAGE_TOKEN_CEILING` ([`token-ceiling.ts`](../../../../blob/main/src/lib/rag/token-ceiling.ts)).
It reads the sum while it holds the crawl lock, so no other run can spend between the read and the
spending. That is the same reason the LLM budget reserves before it calls.

A ceiling is only as good as the sum under it, and checking the sum turned up a bug. `pnpm embed`
wrote its tokens in the same transaction as each batch of vectors, so a killed run kept them. The
crawl only kept its tokens in memory and wrote them once, at the end. A crawl killed half-way (out
of memory, a reboot) was later marked `failed` with `embed_tokens = 0`. The tokens were spent but
never recorded, and the ceiling would have trusted that zero. Now each board's tokens are written
the moment Voyage has charged them. The test runs a real crawl in a child process, waits until
it has paid for one board, and kills it with `SIGKILL`. If you remove the one line that records
the tokens, the test fails.

Even fixed, the sum is a **lower bound** of what the account spent. Query embeddings are not in it,
and neither are runs on another database. At the search limit (20,000 a day), queries could use
about 0.6 M tokens a day if each is about 30 tokens and none hits the cache. At the longest query
the API accepts (2,000 characters, so 500–670 tokens) they could use 10–13 M a day, and the free
tier's 10,000 tokens a minute caps one key at 14.4 M a day. So the ceiling is set below the stop
line, from the team's running total, and it leaves room for queries.

When the ceiling is reached, the crawl doesn't stop. Closed jobs still have to leave the index. So
the crawl runs without embedding, writes new chunks without a vector, and sets
`crawl_runs.ceiling_reached`. `pnpm embed`, which only embeds, refuses to start.

## Try it

Make two calls race for the last dollar and watch the reservation decide. No key needed.

```sh
docker compose up -d db
pnpm vitest run src/lib/llm/budget.test.ts -t "concurrent"
```

Now open `src/lib/llm/budget.ts`, find `pg_advisory_xact_lock` in `reserve`, and comment out that
line. Run the test again. How many calls were sent per round? Put the line back, and then think
about this: why does the rate limiter in `rate-limit.ts` not need the same lock?
