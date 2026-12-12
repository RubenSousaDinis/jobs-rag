> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

> **First half only.** This draft covers PR 2a: the client and the normalisers. PR 3 (the crawl:
> diff by hash, safe deletes) writes the second half and gets the `lesson-01` tag.

# 01. Getting the data: a public API, politely

> Code at tag [`lesson-01`](../../../../tree/lesson-01). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A RAG app is only as good as the documents it retrieves, so the first job is getting them. Here
the documents are open jobs on public Ashby job boards. Each company's board is one public JSON
endpoint with no key. Two ideas make that usable for a daily crawl of ~3,600 boards. First, ask
politely: send the board's last **ETag** (a version tag the server returns with each response) and
the server answers `304 Not Modified`, with an empty body, when nothing changed. Second, trust
nothing you didn't check: **validate** the response's shape, and turn free text ("Remote -
European Union", "$50 per hour") into fixed values a filter can use. That step is
**normalisation**.

## What was built

- [`src/lib/ashby/client.ts`](../../../../blob/lesson-01/src/lib/ashby/client.ts): `fetchBoard(slug, etag)`,
  one request per board with `If-None-Match`, gzip, a plain User-Agent, and backoff on `429`/`5xx`.
- [`src/lib/ashby/schema.ts`](../../../../blob/lesson-01/src/lib/ashby/schema.ts): the response
  shape as zod schemas. A bad job is dropped and counted; a bad board is an `error` result.
- [`src/lib/normalise/`](../../../../tree/lesson-01/src/lib/normalise): pure functions for salary,
  location, workplace, seniority, function and language, and `normaliseJob`, which builds the
  row the database stores.
- [`scripts/probe.ts`](../../../../blob/lesson-01/scripts/probe.ts): prints what the normalisers
  make of one board.
- PR: #7 (client and normalisers). PR 3 adds the crawl.

`fetchBoard` takes `fetch` and the clock as arguments. The tests pass fakes, so every branch
(`200`, `304`, `404`, three retries, a `Retry-After` header, a broken body) runs with no network
and no real waiting. The live script passes a different fetch that counts the bytes on the wire.
The function itself doesn't change.

Validation has two levels. The top level (`jobs` is an array, `apiVersion` is a string) decides
whether the board is usable at all. Then each job is checked on its own. One job with a broken
field costs that job, not the other 40 on the board.

## What was measured

All numbers measured on 2026-12-12 (`pnpm tsx scripts/live-check.ts <slug>`, `curl`, and
`pnpm tsx scripts/coverage-real.ts` over 24 boards picked at random with a fixed seed).

| What | Value | Measured / estimated |
|---|---|---|
| A large board, gzip vs plain | 834 KB on the wire, 2.88 MB decoded | Measured (`curl`) |
| The same request again with its ETag | `304`, 0 bytes, 24 ms | Measured |
| An unknown board | `404`, 9 bytes | Measured |
| Mean time per board, 22 boards | 149 ms | Measured |
| Schema-invalid jobs | 0 of 504 | Measured |
| Jobs with a salary in euros per year | 58% (every job that published numbers) | Measured |
| Jobs with at least one country | 97% | Measured |
| Jobs with no workplace | 11% | Measured |
| Jobs with no seniority | 63% | Measured |
| Jobs whose function is `other` | 0.8% | Measured |
| Jobs not in English | 7% (Portuguese, French, Italian) | Measured, crude heuristic |

The variant that lost: tagging seniority "manager" on every title with the word. On the sample it
tagged 50 of 502 jobs, and many were individual roles: Product Manager, Account Manager, SEO
Manager. The rule now needs a people-management word ("Engineering Manager", "Manager, Accounting")
and tags 20 of 504. A filter for managers should not return account managers.

## Pitfalls

- `Date.parse("-5")` is a valid date in Node (the year −5). The first `Retry-After` parser read a
  negative number as a date in the past and retried at once. A test caught it.
- The global `fetch` decompresses gzip and hides how many bytes crossed the wire, and Ashby sends
  no `Content-Length` on gzip responses. Measuring needed a small fetch over `node:https`.
- `isRemote: true` doesn't mean remote. Real boards send it on hybrid jobs. It is only read when
  `workplaceType` is missing.
- The company name comes from the `jobUrl` path. On 18 of 21 sampled boards with jobs, that segment
  is the lowercase slug ("united-talent-agency"), not a display name.

## Try it

Look at what the rules make of a board, from a saved file, with no network:

```sh
pnpm tsx scripts/probe.ts quillfeather --file fixtures/synthetic/quillfeather.json
```

Then change one title in that file, for example "Senior Backend Engineer" to "Member of Technical
Staff", and run it again. Does the seniority column follow? Open
`src/lib/normalise/seniority.ts` and find the line that decided it.
