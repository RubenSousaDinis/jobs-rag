> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 11f. When everything is missing, doubt the check

> A short companion to lesson 01 (safe deletes). Untagged; the code is on `main` after PR 11f.

## The concept

An API can be right and still send people to a dead page. Some companies turn off their
Ashby-hosted job page and show their jobs on their own site. Ashby's public API goes on listing
those jobs, each with a `jobUrl` that is a 404. We copied the API faithfully and showed buttons that
opened "page not found".

The fix is a second question, "does this board's page exist?", and a rule that deletes on the
answer. Any rule that deletes on absence has two ways to be wrong:

- **One answer is wrong.** Ask again on another day before acting, and count only the answer that
  means "gone". A timeout means "I don't know", never "no".
- **Every answer is wrong in the same way.** If Ashby moves its pages, all of them are 404 today and
  again tomorrow. Asking twice doesn't help. What gives it away is the *amount*: 56 missing pages is
  news about 56 companies, and 3,651 missing pages is news about the check.

So the crawl collects every answer first, and only then decides whether to believe them.

## What was built

- [`src/lib/ashby/hosted-page.ts`](../../src/lib/ashby/hosted-page.ts): one `HEAD`, three answers:
  `present` (200), `missing` (404), `unknown` (anything else).
- [`src/lib/crawl/decide.ts`](../../src/lib/crawl/decide.ts), `decidePages`: the whole rule as a pure
  function. Per board it returns `fetch`, `keep` (first 404), `remove` (second in a row) or `out`
  (already removed).
- [`src/lib/crawl/crawl.ts`](../../src/lib/crawl/crawl.ts), `checkPages`: all the checks, one
  decision, one transaction, and then the boards.
- [`scripts/measure-hosted-pages.ts`](../../scripts/measure-hosted-pages.ts): the measurement below.

## What was measured

All on 2026-12-24, with `npx tsx scripts/measure-hosted-pages.ts --corpus-jobs 56583` (3,802 requests
to Ashby, no keys, no database). 56,583 is the number of jobs the app's home page showed that day.

| Question | Answer |
|---|---|
| Boards checked | 3,651 |
| Pages that are 404 | 56 (1.53%) |
| The API's answer for those 56 | 404 for 23, 200 for 33 |
| Of the 56, boards with listed jobs | 17, holding 755 jobs (1.33% of 56,583) |
| Largest single board | 347 jobs |
| Board page 404 but its job page opens | 0 of 17 |
| 404 pages asked a second time in the same run | 56 of 56 still 404 |
| Slug with its letter case swapped | 10 of 10 still open |
| `HEAD` against `GET` | same status on 10 of 10; a `GET` body was 9,125 to 72,595 characters |
| Time | 914 s in all, median 500 ms per `HEAD` |

What lost:

- **Checking a job's page instead of the board's.** It gave the same answer on all 17 boards, and it
  needs a stored job to ask about, which a removed board no longer has.
- **Checking each board just before fetching it.** Simpler, but by the time the pattern is visible,
  half the boards have already been skipped.
- **A guard on deletions only.** On the first all-404 day nothing is due for deletion yet, so this
  guard sees nothing wrong. Every board is skipped and the corpus silently stops updating. Ours
  counts first 404s too.

The guard is 5%, of jobs or of boards. The first real run needs 1.33% and 1.53%, so it fits more than
three times over.

## Pitfalls

- **Clear the ETag with the jobs.** The board's content doesn't change while its page is off. With
  the old ETag stored, a returning board answers `304 Not Modified` over zero stored jobs, for good.
- **"Unknown, so carry on as usual" is wrong for a removed board.** Carrying on would store and embed
  its dead links again after a single timeout. A removed board waits for a real 200.
- **A slow host is worse than a broken one.** With a 10 s limit and two requests at a time, 3,651
  hanging checks would take about five hours. After 10 unknown answers in a row the checks stop, and
  the crawl goes on without them.
- **An empty database has no percentage of jobs.** On a first crawl, 404s hold back 0 of 0 jobs, which
  looks harmless. That is why boards are counted as well.
- **A guard that never stops the run is easy to miss.** Ours logs a `WARNING` and the run ends `ok`.
  That protects the corpus, but no alarm fires.

## Try it

Remove the guard and see which tests notice. In `decidePages`, change `const believed =` to
`const believed = true ||`, then run (with the local database up):

```sh
pnpm vitest run src/lib/crawl/decide.test.ts src/lib/crawl/crawl.test.ts
```

Five tests fail. Read the one called "every page 404": without the guard, what does day one do, and
what does day two do? Then look for a rule in your own code that deletes what it can't find. What
would it do on the day it can't find anything?
