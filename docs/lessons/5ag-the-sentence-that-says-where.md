> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5ag. The sentence that says where you must live

> Code at tag [`lesson-5ag`](../../../../tree/lesson-5ag). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Search ranks the passages of an ad by how close they are to what you asked. A CV talks about skills,
so the passages that come back talk about skills. The one line that decides whether you can take the
job at all, "you must be based in Canada", is close to nothing in a CV. Ranking will rarely pick it.

So don't rank for it. Fetch it. When a fact is always needed, get it by the job's id, with a rule that
knows what it looks like, and hand it to the model beside the ranked passages.

The same idea applies to a missing fact. An ad that says only "Remote" names no country, so a country
filter drops it. That is right for a search box and wrong for a match, so it becomes a choice the
caller makes, off by default. It is a wider net than it sounds: the filter reads tags, and there is
no list of cities, so "Remote, Smalltown" has no tag either.

## What was built

- [`src/lib/rag/residence.ts`](../../../../blob/lesson-5ag/src/lib/rag/residence.ts): pure rules that
  score one sentence from 0 to 3, and pick an ad's passage.
- [`src/lib/rag/residence-passages.ts`](../../../../blob/lesson-5ag/src/lib/rag/residence-passages.ts):
  one bounded read by job id, for up to eight jobs.
- [`src/service/server.ts`](../../../../blob/lesson-5ag/src/service/server.ts): `POST /v1/residence`,
  behind the same secret, body limit, slots and deadline as search.
- [`src/lib/search/client.ts`](../../../../blob/lesson-5ag/src/lib/search/client.ts): `residence()`. An
  older service answers 404, and that reads as "no passages".
- [`src/lib/rag/filters.ts`](../../../../blob/lesson-5ag/src/lib/rag/filters.ts):
  `includeUnknownLocation`.
- [`scripts/residence-report.ts`](../../../../blob/lesson-5ag/scripts/residence-report.ts): the counts,
  times and worst case below, and a sample for a hand check.
- PR: [#106](https://github.com/RubenSousaDinis/jobs-rag/pull/106)

A rule is a pattern that ends where a place should start, plus a test of the next words. "Remote in"
needs a country or region the location code knows. "Must be based in" accepts any capitalised word,
because a place nearly always follows. Then come the guards: a restriction denied, a duty, offices,
customers, agencies, pay notes per country, and perks that last four weeks.

A restriction or an exclusion scores 3 and beats "open to", wherever it is in the ad.

## What was measured

On the local pilot (4,190 jobs, 1,097 of them remote). Measured with `pnpm residence:report`; the
hand checks on its `--others --seed 7` and `--others --seed 8` samples; the filter row by calling
`POST /v1/search` on `pnpm service` with the flag off and on.

| What | Value |
|---|---|
| Remote jobs with a passage | 311 of 1,097 (28%): 35 a restriction or an exclusion, 236 where it is open, 40 a weaker sign |
| Hand check on other ads, 20 with a passage | 20 say where one may live or work |
| The same, 20 without | 18 say nothing; 2 missed, both about which office to be in |
| Eight ids, 137 different batches | median 18 ms, p95 29 ms, slowest 51 ms |
| Worst text we could build, eight full ads | 0.9 to 1.2 s of CPU in all; longest stretch without a pause 29 ms |
| Jobs open to Portugal, flag off / on | 150 / 181 |

The hand check used ads that aren't remote, which no rule had been written from, one per company. A
first sample found 2 clear misses in 20; two rules were added for them, and the numbers above are from
the second. Ads that aren't remote talk about offices more, so remote ads may differ.

What lost:

| Variant | Result |
|---|---|
| Any words allowed between "must" and "based in" | Caught duties ("you must visit growers based in Chile") and beat the real restriction. Only listed filler words are allowed now |
| Any sentence with "X only" | An ad can carry one pay note per country: "Portugal only: the salary is…" It reads as a restriction |
| "Location:" followed by any capitalised word | About 140 more jobs, nearly all naming only "Remote", which says nothing |
| Asking a model | Not tried: a cost and a delay on every request, for sentences this regular |

## Pitfalls

- **"us" is a country.** The location code lowercases its input, so "join us" named the United States.
  The rules drop the lowercase word first.
- **"Not" turns a sentence round.** "You don't need to live in Spain" held every word of a restriction
  and scored as one. The first version hid the real restriction behind it.
- **A deadline can't stop code that never pauses.** The rules are synchronous. The first version, given
  text built to make it slow, ran for 5.6 s or more, and health checks waited too. Now the text is
  capped, each rule looks at a few matches, and other work gets a turn before every passage.
- **Two "remote only" sentences.** "Remote only" says nothing about a place, "US only" does. The word
  before "only" has to be one.
- **Two versions live at once.** The app deploys in minutes, the search service when someone installs
  it. The new client was run against the old service, and the old client against the new one. The old
  service ignores the unknown filter and doesn't echo it, so the caller can tell it wasn't applied.
- **What the rules can't see.** English only. One passage per job. A wording nobody listed.

## Try it

Add a wording the rules miss to the list in `residence.test.ts`, watch it fail, then fix it without
breaking a lookalike.

```sh
pnpm vitest run src/lib/rag/residence.test.ts
```

Try "Pick any desk between Lisbon and Tallinn." Then try "You will visit any client between Lisbon and
Tallinn." The second is a sales territory. What tells them apart, and is it worth a rule?
