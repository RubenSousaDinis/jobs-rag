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
caller makes, off by default.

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
- PR: 5ag (issue #101)

A rule is a pattern that ends where a place should start, plus a test of the next words. "Remote in"
needs a country or region the location code knows. "Must be based in" accepts any capitalised word,
because a place nearly always follows and there is no list of cities here. Then come the guards:
offices, customers, equal-opportunity text, pay notes per country, and perks that last four weeks.

## What was measured

On the local pilot (4,190 jobs, 1,097 of them remote, 33,604 passages). Measured, unless marked.

| What | Value |
|---|---|
| Remote jobs with a passage | 313 of 1,097 (29%): 24 a restriction, 249 where it is open, 40 a weaker sign |
| Hand check, 20 hits | 20 say where one may live or work |
| Hand check, 20 jobs without one | 19 say nothing; 1 missed ("working flexibly across" a country) |
| Eight ids over HTTP, 137 different batches | median 9.1 ms, p95 16.1 ms, slowest 42.2 ms |
| Answer size for eight ids | median 1.8 KB, largest 6.7 KB |
| Jobs open to Portugal, flag off / on | 150 / 181: the 31 remote ads that name no place |

The rules were tuned on the same ads they were checked on, so the hand check flatters them. The ads
that aren't remote were not used for tuning: of 75 different sentences found there, about 3 were wrong.

What lost:

| Variant | Result |
|---|---|
| Any sentence with "X only" | One company writes "X-based roles only: the salary is…" once per country, in the same ad. It reads as a restriction and is a pay note |
| "Location:" followed by any capitalised word | About 140 more jobs, nearly all "Location: Remote", which says nothing |
| Asking a model | Not tried: a cost and a delay on every request, for sentences this regular |

## Pitfalls

- **"us" is a country.** The location code lowercases its input, so "join us" named the United States.
  The rules drop the lowercase word first.
- **Two "remote only" sentences.** "Remote only" says nothing about a place, "US only" does. The word
  before "only" has to be one.
- **Two versions live at once.** The app deploys in minutes, the search service when someone installs
  it. The new client was run against the old service, and the old client against the new one. The old
  service ignores the unknown filter and doesn't echo it, so the caller can tell it wasn't applied.
- **What the rules can't see.** English only. One passage per job. "The team is based in…" is still
  sometimes taken for the job.

## Try it

Add a wording the rules miss to the list in `residence.test.ts`, watch it fail, then fix it without
breaking a lookalike.

```sh
pnpm vitest run src/lib/rag/residence.test.ts
```

Try "Working flexibly across Italy." Then try "You will sell flexibly across Italy." The second is a
sales territory. What tells them apart, and is it worth a rule?
