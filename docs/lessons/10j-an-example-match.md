> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 10j. An example match: a recording as a page

> Untagged; the code is on `main` after PR 10j (issue #70, PRD 006).

## The concept

The CV match is the feature that sets this site apart, and it is rationed: 3 matches a day per
address, 30 a day in all, $2 of model calls a day. On launch day most visitors will meet "Today's
matches are used up", and most people trying the app have no CV to hand anyway. So they never see it.

The fix is to show a match that already happened. A synthetic CV's match is recorded once and
served as a page to everyone, as often as they like, at no cost. Two ideas carry it. First,
**a recording is data, so it has a schema**: the page reads the same wire format a live match
streams to the browser, checked by the same zod schema, and renders it with the same component.
Second, **a fallback is chosen, never assumed**: when a newer example exists and is fresh, it wins;
when it is missing, stale, from the future or malformed, the committed one is shown instead.

## What was built

- [`scripts/match-example.ts`](../../scripts/match-example.ts) (`pnpm match:example`): replays the
  recorded match of `fixtures/cv/backend-payments.txt` through the real `matchCv` on a fresh build
  of the synthetic fixture corpus, in a throwaway database, and writes
  [`src/lib/match/example/fallback.json`](../../src/lib/match/example/fallback.json). No network
  and no API key: a request one byte different from the recording fails loudly.
- [`src/lib/match/example/example.ts`](../../src/lib/match/example/example.ts): the file's schema
  (the wire's matched outcome plus the CV, the date and whether the jobs are real), a string table
  that stores repeated passages once, and `pickExample`, which prefers "today's" example when it
  was made today or yesterday (UTC).
- [`src/app/match/example/page.tsx`](../../src/app/match/example/page.tsx): a static page,
  revalidated hourly, that renders `MatchResult` in an example mode: "the invented CV" in place of
  "your CV", no View ad or Apply links on invented jobs, and a link to match your own CV.
- `/match` links to it under the form, and every "used up" refusal links to it too.

## What was measured

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen: compact JSON with a string table | committed file size | 60,383 bytes | measured | `pnpm match:example` |
| Lost: compact JSON, no table | same | 105,042 bytes | measured | `JSON.stringify` of the same file |
| Lost: indented JSON | same | 135,318 bytes | measured | first run of the script |
| Cost to view the example | model calls, ledger rows, limiter slots | 0 | measured by test | `pnpm test src/app/match/example` |

The budget was 100 KB. A matched outcome repeats itself: each citation carries the whole passage
it cites (so a passage cited by four sentences is stored four times), and each reason's citations
appear twice, once in the line's spans and once in its CV/Job pair. 48 cited blocks held only 12
distinct passages. Storing each long repeated string once, as `{"$s": index}`, cut the file to
57 % of the plain compact size. The table is checked the safe way round: the schema validates the
*unpacked* document, so a broken table makes the file unreadable, never half-shown.

## Pitfalls

- **A recording is not a wire outcome.** `fixtures/llm/cv-match.json` holds raw model responses,
  not what the page reads. Turning one into the other by hand would have duplicated the parser.
  Running it through `matchCv` reuses the real path, and a change to the prompt shows up as a
  replay miss instead of a silently stale example.
- **Static is a promise the import graph has to keep.** A page that imports the limiter "just for
  a constant" ends up with a database client in its bundle. The test walks the page's imports and
  fails on any limiter, ledger, database, search or model module, and on `next/headers`.
- **A dynamic `readFileSync(path)` traces the whole project.** Next's build warned that a path
  passed as an argument makes it include every file in the deployment. The fix was one static
  path expression in the reader, and a separate `jsonOrNull` the tests can feed.
- **Words written for a live match lie on an example.** "No embedding provider is set up on this
  deployment" described the recording run, not production; "your CV" named the wrong person. The
  example drops the first and passes "the invented CV" to the heading, lead and margin.

## Try it

See which example wins without writing the daily job.

```sh
pnpm vitest run src/lib/match/example -t "a fresh today file is used"
```

Then read `todayFile` in `example.test.ts`: change its `madeAt` to three days ago and watch the
test pick the fallback. Ask yourself why a file "from the future" is refused too (a clock skew on
the machine that wrote it should not pin an example to the page for days).
