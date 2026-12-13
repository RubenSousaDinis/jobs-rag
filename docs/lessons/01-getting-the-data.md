> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 01. Getting the data: a public API, politely

> Code at tag [`lesson-01`](../../../../tree/lesson-01). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A RAG app is only as good as the documents it retrieves, so the first job is getting them. Here
the documents are open jobs on public Ashby job boards. Each company's board is one public JSON
endpoint with no key. Four ideas make that usable for a daily crawl of ~3,600 boards. **Ask
politely**: send the board's last **ETag** (a version tag the server returns with each response)
and the server answers `304 Not Modified`, with an empty body, when nothing changed. **Trust
nothing you didn't check**: validate the response's shape, and turn free text ("Remote - European
Union", "$50 per hour") into fixed values a filter can use. That step is **normalisation**.
**Diff by hash**: a hash of each job's content says whether it changed since the last crawl, and a
hash of each chunk says whether its vector is still valid, so an unchanged job costs nothing.
**Delete carefully**: a job that disappears is deleted, but a run that would delete too much
deletes nothing and stops.

## What was built

- [`src/lib/ashby/client.ts`](../../../../blob/lesson-01/src/lib/ashby/client.ts): `fetchBoard(slug, etag)`,
  one request per board with `If-None-Match`, gzip, a plain User-Agent, and backoff on `429`/`5xx`.
- [`src/lib/ashby/schema.ts`](../../../../blob/lesson-01/src/lib/ashby/schema.ts): the response
  shape as zod schemas. A bad job is dropped and counted; a bad board is an `error` result.
- [`src/lib/normalise/`](../../../../tree/lesson-01/src/lib/normalise): pure functions for salary,
  location, workplace, seniority, function, language and the company's display name, and
  `normaliseJob`, which builds the row the database stores.
- [`src/lib/crawl/decide.ts`](../../../../blob/lesson-01/src/lib/crawl/decide.ts): every crawl
  decision as a pure function: what a `200`, `304`, `404` or error does to a board, which jobs are
  new, changed, unchanged or gone, which chunks need a vector, and the 20% delete guard.
- [`src/lib/crawl/crawl.ts`](../../../../blob/lesson-01/src/lib/crawl/crawl.ts) and
  [`store.ts`](../../../../blob/lesson-01/src/lib/crawl/store.ts): the run itself and its SQL.
- [`src/lib/crawl/file-fetch.ts`](../../../../blob/lesson-01/src/lib/crawl/file-fetch.ts): a `fetch`
  that answers from `<dir>/<slug>.json`, with the file's hash as ETag, so the same crawl runs with
  no network.
- PRs: #7 (client and normalisers), PR 3 (the crawl).

The crawl runs in two phases. First, per board and in one transaction: insert new jobs and their
chunks, update changed ones, touch unchanged ones. Deletions are only collected. Then, once: if the
run would delete more than 20% of all jobs, it deletes nothing, is marked `aborted`, and exits
non-zero. Otherwise it deletes. The guard sees the whole run's deletions before any is applied.
Takedowns (a board an employer asked us to remove, marked `blocked`) don't wait for any of
this: they are deleted before the first fetch, on their own 20% guard.

`fetch`, the clock and the embedder are passed in. The tests pass fakes, so every branch runs with
no network, no waiting and no API key.

## What was measured

All measured on 2026-12-12. Rows 1–9 come from PR 2a (`scripts/live-check.ts`, `curl`,
`scripts/coverage-real.ts` over 24 boards picked with a fixed seed). The rest come from the pilot:
`pnpm crawl --limit 200` on 200 live boards, picked by ordering slugs by md5 (a fixed, roughly
random order, not the alphabetical head), then `pnpm storage:report`.

| What | Value | Measured / estimated |
|---|---|---|
| A large board, gzip vs plain | 834 KB on the wire, 2.88 MB decoded | Measured |
| The same request again with its ETag | `304`, 0 bytes, 24 ms | Measured |
| Schema-invalid jobs | 0 of 504 | Measured |
| Jobs with a salary in euros per year | 58% | Measured |
| Jobs with at least one country | 97% | Measured |
| Jobs with no workplace | 11% | Measured |
| Jobs with no seniority | 63% | Measured |
| Jobs whose function is `other` | 0.8% | Measured |
| Jobs not in English | 7% | Measured, crude heuristic |
| Pilot, first run | 200 requests: 199 × `200`, 1 × `404`; 56.6 s; 4,191 jobs at 179 companies; 33,625 chunks | Measured |
| Pilot, second run at once | 199 × `304`, 1 × `404`; 49.9 s; 0 rows written | Measured |
| Chunks per job | mean 8, median 8, p90 11, max 22 | Measured |
| Chunk length | median 627 characters; 12.9% under 200 | Measured |
| Text-side storage (no vectors yet) | chunks 21.3 MB, jobs 0.9 MB per 1,000 jobs | Measured |
| Jobs that are multi-location copies | 1.9% (4,110 distinct `dedupe_key` in 4,191) | Measured |
| Time for all ~3,600 boards | ≥ 15 min, set by the 250 ms spacing | Estimated from the second run |

The second run took 49.9 s for 200 requests. 199 gaps of 250 ms are 49.75 s, so the spacing, not
Ashby, sets the time.

The variant that lost: storing a board's new ETag together with its inserts. If the guard then
held the deletions back, the next run got a `304` for that board and never saw them again. Now a
board with deletions keeps its old ETag until they are applied.

## Pitfalls

- `Date.parse("-5")` is a valid date in Node (the year −5). The first `Retry-After` parser read a
  negative number as a date in the past and retried at once. A test caught it.
- `isRemote: true` doesn't mean remote. Real boards send it on hybrid jobs.
- The company name comes from the `jobUrl` path. On 18 of 21 sampled boards it is the lowercase
  slug ("united-talent-agency"). A fixed rule turns it into "United Talent Agency". The name starts
  every chunk heading, so it is inside every chunk hash: it is decided before anything is embedded.
- The tests passed, and the first real run failed on every board. The scripts connect through
  drizzle, which replaces postgres.js's date handling; the tests used a bare client. Now the tests
  use the same `connect()` as the scripts.
- An ETag can outlive the data it describes. The first version kept a board's ETag after its jobs
  were deleted (dead after three `404`s, or blocked). If the board came back unchanged, it answered
  `304` and stayed empty for good. Review caught it; the ETag is now cleared in the same
  transaction as the deletion.
- Not handled: an employer who renames their board. The same job ids then appear under a new slug
  while the old board still holds them, and the new board's transaction fails on the primary key
  until the old board is marked dead (three runs).
- On a small corpus the 20% guard trips easily: emptying one of the three synthetic boards would
  delete 3 of 7 jobs, and the run aborts.

### A rule fix and the rows already stored (PR 2c)

"Jersey City, NJ" was tagged with Jersey, the Channel Island, so a US job passed a Europe filter.
The cause is a class, not a string: place names that contain a country's name. The fix has three
parts: the longest place name wins ("New South Wales" is Australia, never Wales); a short list of
such names; and a US state next to a name beats a country of the same name ("Lebanon, NH"), but
only where a town can stand. The first version applied that last rule anywhere, and review found
it hid jobs: "London, UK, New York, NY" lost GB. Hiding a job from the right person is worse than
showing it to one extra, so an ambiguous part now keeps its country. On the pilot the fix changed
3 of 571 distinct location strings and dropped no correct country **(M)**.

Then the harder question: how does the fix reach the 4,191 jobs already stored? Recomputing from
the database looked obvious, and it was wrong. The location tags also come from the address
country and the secondary locations, which are not stored, and 56% of jobs carry a tag from them
**(M)**. A recompute would have deleted a country from more than half the corpus. The fix goes
through the crawl instead: `pnpm crawl --refetch` skips the ETag, so every board is normalised
again. Because `content_hash` covers every derived column, the normal diff does the rest, and a
tags-only fix embeds nothing. The lesson: before you write a "recompute" command, check that every
input to the function is stored.

## Try it

Crawl the synthetic boards with no network and no key, change two ads, and predict what the crawl
will do before it does it.

```sh
docker compose up -d db && pnpm db:migrate
pnpm crawl --fixtures fixtures/synthetic        # 7 jobs, 15 chunks
pnpm crawl --fixtures fixtures/synthetic        # every board answers 304
```

Open `fixtures/synthetic/quillfeather.json`. In the first job (Senior Backend Engineer) change the
salary's `minValue` from `90000` to `95000`. In the fourth (Staff Data Scientist) add a few words
to the sentence in `descriptionHtml`. Now predict: how many jobs are updated, and how many chunks
need a new vector? Then check:

```sh
pnpm crawl --fixtures fixtures/synthetic --dry-run
git checkout fixtures/synthetic                  # undo the edits
```

Answer, measured: `quillfeather ok (200) listed=4 jobs +0 ~2 =2 -0 chunks +2 embed=2 reuse=0 -2`.
Two jobs changed, and each needs one new vector. The salary lives only in the facts chunk; this
description has no headings, so it is a single chunk. Open `src/lib/crawl/decide.ts` and find
where each number was decided.
