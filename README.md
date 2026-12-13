# jobs-rag

> **Status: under construction.** This README is a skeleton. Each section says what is real today
> and what arrives later. Nothing below is a measured result yet.

## 1. What it is

A search app over open jobs from companies that publish them on public Ashby job boards. Ask in
plain words ("remote staff backend in the EU, €120k+") and get matching jobs with editable filter
chips, or paste your CV and see which jobs fit, with every reason quoted from the ad.

- Live demo: not deployed yet.
- Screenshot: none yet. The UI is being designed.

## 2. What you can learn here

The repository is built in public, one pull request at a time, as a course in retrieval-augmented
generation (RAG) and applied AI. It is for engineers who can code and have not yet shipped
retrieval. Each lesson ties one concept to the PR that built it and keeps every measurement,
including the ideas that lost.

## 3. Run it in 5 minutes with no keys

You need Docker, Node 22.11+ and pnpm 9. No `.env` file and no API keys.

```sh
pnpm install
docker compose up -d db   # Postgres 17 + pgvector on localhost:55432
pnpm db:migrate           # creates every table and index
pnpm test                 # unit tests + database tests (each makes its own database)
pnpm crawl --fixtures fixtures/synthetic   # crawl three synthetic boards from files, no network
pnpm dev                  # http://localhost:3000 (a placeholder page for now)
```

Today this gives you the full schema and a few synthetic jobs and chunks (no vectors yet).

To load the synthetic job corpus (199 jobs, 20 invented companies) into a fresh database instead,
run `pnpm dev:setup`: it migrates, crawls `fixtures/corpus/` from files, loads the committed
vectors from `fixtures/embeddings/` when they exist, and rebuilds the keyword statistics. The
vectors themselves land with PR 4c; until then it ends with text search working and says what is
missing. `pnpm embed --dry-run` shows what embedding the rest would cost, without calling Voyage.

Port 55432, not 5432, so it doesn't collide with a Postgres already installed on your machine. To
use another database, set `DATABASE_URL` (see `.env.example`).

## 4. The learning path

One lesson per concept, in `docs/lessons/`, each tagged `lesson-NN` on the commit that completed
it. None is written yet; links and tags appear as the PRs land.

| # | Lesson | Built in PR | Runs with no keys | Status |
|---|---|---|---|---|
| 01 | [Getting the data: a public API, politely (ETag, diff by hash, safe deletes)](docs/lessons/01-getting-the-data.md) | 2a–3 | Yes | Draft · tag `lesson-01` |
| 02 | [Chunking: size, overlap, headings](docs/lessons/02-chunking.md) | 4a | Yes | Draft · tag `lesson-02` |
| 03 | Embeddings in Postgres: document vs query, dimensions, `halfvec`, HNSW | 4 | Yes | Not written |
| 04 | [Vector search with filters, and the query that returns 0 rows](docs/lessons/04-vector-search-with-filters.md) | 5 | Yes (stand-in vectors until 4c) | Draft · tag after real vectors |
| 05 | [Keyword search and hybrid: RRF, and why Postgres needs help without IDF](docs/lessons/05-keyword-search-and-hybrid.md) | 5 | Yes | Draft · tag after real vectors |
| 06 | [The unit of the answer is not the unit of retrieval: grouping by job](docs/lessons/06-grouping-by-job.md) | 5 | Yes | Draft · tag after real vectors |
| 07 | Measuring retrieval: gold set, recall@k, MRR, a frozen corpus, pooling bias | 6 | Yes | Not written |
| 08 | [Looking at retrieval before an LLM hides it: the search page and its panel](docs/lessons/08-search-ui.md) | 7 | Yes | Draft · untagged |
| 09 | [A public LLM endpoint: rate limits, budgets, what to do when the money runs out](docs/lessons/09-limits-and-budget.md) | 8 | Yes | Draft · tag `lesson-09` |
| 10 | Query understanding: plain words → filters with structured output | 9 | Replay | Not written |
| 11 | Grounded answers: citations from `search_result` blocks, refusals, fallbacks | 10 | Replay | Not written |
| 12 | From 5,000 to 60,000 jobs: what changed at full size | 11 | Read-only | Not written |
| 13 | Measuring answers: does each citation support its claim? | 14 | Replay | Not written |

Every lesson uses the same five headings: [docs/lessons/TEMPLATE.md](docs/lessons/TEMPLATE.md).

## 5. Eval results

No eval has run yet. The first rows (vector, text and hybrid retrieval over a frozen snapshot and
over the synthetic fixture corpus) arrive with PR 6, and will be shown here and on the app's
`/eval` page.

## 6. What it costs to run

Not measured yet. The design target is $0 in hosting and data (free tiers only) plus a hard cap of
$40/month on LLM calls. Measured numbers replace this paragraph once the full crawl has run
(PR 11).

## 7. Licences, data sources and attribution

- **Code:** MIT, see [LICENSE](LICENSE).
- **Lessons, docs and the synthetic fixture corpus:** CC BY 4.0, see [LICENSE-docs](LICENSE-docs).
- **Real job ads** are not in this repository and are not licensed by it. They belong to the
  employers. The app fetches them at run time from public job boards and shows short excerpts that
  link back to the original ad.
- **Company list:** fetched from [datascry/openroles](https://github.com/datascry/openroles)
  (MIT). See [NOTICE](NOTICE).
- "Ashby" is a trademark of its owner. This project is **not affiliated with, endorsed by, or
  sponsored by Ashby**.
