# Fixtures

Test data for the Ashby client and the normalisers. Everything committed here is **synthetic**:
invented companies, invented ads, written by hand (spec §20.6). Real job ads are employers' text
and never enter git.

| Folder | What | Committed | Written by |
|---|---|---|---|
| `synthetic/` | A few small boards that the unit tests and `pnpm crawl --fixtures fixtures/synthetic` read (PR 2a, PR 3) | Yes | Hand-written |
| `corpus/` | The ~200-ad synthetic corpus for the no-keys path and the eval (PR 2b) | Yes | Hand-written |
| `real/` | Real responses fetched while developing, to check the shape and the rule coverage | **No** (git-ignored, CI fails if tracked) | `scripts/fetch-real-sample.ts`, `scripts/live-check.ts` |

## The convention for `corpus/` (PR 2b)

- One file per invented company: `fixtures/corpus/<slug>.json`.
- Each file is the **exact response body** of the board endpoint,
  `GET https://api.ashbyhq.com/posting-api/job-board/<slug>?includeCompensation=true`: a top-level
  object with `apiVersion` (a string, `"1"`) and `jobs` (an array).
- Every file must parse with `ashbyBoardSchema` from `src/lib/ashby/schema.ts`. That schema is
  the contract: the crawl and the tests read corpus files through the same code path as live
  responses.
- `jobUrl` and `applyUrl` follow Ashby's pattern,
  `https://jobs.ashbyhq.com/<Company Name>/<job id>` (and `/application`). The company's display
  name is read from that path segment, so write it the way the name should appear
  (URL-encoded if it has spaces: `Vale%20de%20Lumen`).
- `id` is a UUID, unique across the corpus.
- No real company, person, or ad text, not even paraphrased.

## Crawling from files

`pnpm crawl --fixtures <dir>` answers each board from `<dir>/<slug>.json` through the same code as a
live crawl. The ETag is the file's hash: an unchanged file answers `304`, an edited one `200`, a
missing one `404`. Add `--dry-run` to see the plan without writing.

## Fetching real responses

```sh
pnpm tsx scripts/fetch-real-sample.ts 22            # seeded sample of live boards, 1 s apart
pnpm tsx scripts/coverage-real.ts                   # what the normalisers recover from them
```

Both stay within `fixtures/real/`. Fetch at most 25 boards in one sitting, each once.
