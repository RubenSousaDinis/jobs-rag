# Fixtures

Test data for the Ashby client and the normalisers. Everything committed here is **synthetic**:
invented companies, invented ads, written by hand (spec §20.6). Real job ads are employers' text
and never enter git.

| Folder | What | Committed | Written by |
|---|---|---|---|
| `synthetic/` | A few small boards that the unit tests and `pnpm crawl --fixtures fixtures/synthetic` read (PR 2a, PR 3) | Yes | Hand-written |
| `corpus/` | The 200-ad synthetic corpus for the no-keys path and the fixture eval (PR 2b) | Yes | Written for this repo; generated from `scripts/corpus/` |
| `real/` | Real responses fetched while developing, to check the shape and the rule coverage | **No** (git-ignored, CI fails if tracked) | `scripts/fetch-real-sample.ts`, `scripts/live-check.ts` |
| `llm/` | Recorded Claude responses for `LLM_MODE=replay` (spec §20.3): `query-parse.json` holds the query → filters answers for the home page's examples, the filter gold set and the fixture gold set, all synthetic sentences (PR 9b) | Yes | `scripts/parse-measure.ts … --record`, from real calls; each holds the response body minus its message id and thinking signatures (`src/lib/llm/replay.ts`). `cv-match.json` holds one recorded CV match for `/match` in replay mode (PR 10b) |
| `cv/` | Seven synthetic CVs for the CV match's real-call measurements (`scripts/match-measure.ts`, PR 10b; `match-place.ts`, PR 10q): three that fit fixture jobs (backend payments, gameplay programmer, physical therapist), one in Portuguese (product designer), one that fits nothing in the corpus (cellist), a backend engineer in Lisbon and one whose CV names no home country (PR 10q). No real person, employer, or contact detail | Yes | Hand-written |
| `match/` | Real Opus answers about invented ads (`scripts/match/place-ads.ts`) for the synthetic gameplay CV: `place-before.json` (the prompt before PR 10o), `place-lost.json` (its first version), `place-final.json` (the one shipped). `where-answers.json`: the same for the held-out ads of `scripts/match/where-ads.ts` (PR 10q), scored again for $0 by `scripts/match-place.ts ads-report`. `example-before-10q.json`: the example page's file as it was before PR 10q, which must still be read | Yes | `scripts/match-measure.ts place`, `scripts/match-place.ts ads <set> --save`; each holds the answers' text and citations |

## `corpus/` (PR 2b)

200 job ads across 20 invented companies (one board has 0 jobs), with the awkward cases of real
boards on purpose and needles for the fixture eval. **Read [`corpus/NOTES.md`](corpus/NOTES.md)**:
the corpus date, the companies, which job ids cover each awkward case, and the needles with their
right answers.

- One file per invented company: `fixtures/corpus/<slug>.json`, the **exact response body** of the
  board endpoint, `GET https://api.ashbyhq.com/posting-api/job-board/<slug>?includeCompensation=true`:
  a top-level object with `apiVersion` (`"1"`) and `jobs`, every job with the API's fields in the
  API's order.
- Every file parses with `ashbyBoardSchema` from `src/lib/ashby/schema.ts`, with 0 jobs dropped. That
  schema is the contract: the crawl and the tests read corpus files through the same code path as
  live responses.
- `jobUrl` and `applyUrl` use the host **`jobs.example.com`** in Ashby's path shape,
  `https://jobs.example.com/<company segment>/<job id>` (and `/application`), so a fixture link never
  lands on a real site. The company's display name is read from that segment: most are lowercase
  slugs (`quarrylane`), a few are capitalised names (`Mossgrove%20Robotics`), as on real boards.
- `id` is a UUID derived from the company slug and a job key, unique across the corpus and stable
  when jobs are added or reordered.
- **Generated, not edited.** The JSON and `NOTES.md` come from `pnpm tsx scripts/corpus/build.ts`
  (deterministic: no clock, no randomness). To change an ad, edit its company spec in
  `scripts/corpus/companies/` and rebuild; `scripts/corpus/corpus.test.ts` fails if the committed
  files differ from the generator's output by one byte.
- No real company, product, person, or ad text, not even paraphrased.
- **Licence:** the corpus is documentation, under **CC BY 4.0** like the lessons (`LICENSE-docs`).

```sh
pnpm tsx scripts/corpus/build.ts                           # regenerate fixtures/corpus/
pnpm tsx scripts/corpus/build.ts --report quarrylane       # per-ad lengths and derived fields
pnpm tsx scripts/corpus/stats.ts fixtures/corpus fixtures/real   # the corpus beside a real sample
```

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
