# jobs-rag

A public RAG app over open jobs from companies that publish them on public Ashby job boards, built
in public by a team of AI agents, one pull request at a time. Section 3 gets your own copy
answering searches on a corpus you choose.

## 1. What it is

A search app over open jobs from companies that publish them on public Ashby job boards. Ask in
plain words ("remote staff backend in the EU, €120k+") and get matching jobs with editable filter
chips, or paste your CV and see which jobs fit, with every reason quoted from the ad.

- Live demo: goes public with the launch, planned for 2027-01-15.
- Screenshot: none here yet.

## 2. What you can learn here

The repository is built in public, one pull request at a time, as a course in retrieval-augmented
generation (RAG) and applied AI. It is for engineers who can code and have not yet shipped
retrieval. Each lesson ties one concept to the PR that built it and keeps every measurement,
including the ideas that lost.

## 3. Run your own

Two paths: **no keys** (a synthetic corpus, text search, $0, about 5 minutes) and **your own
corpus** (a few real Ashby boards you choose, with vectors and the model that reads your query).

### Prerequisites

- Node 22.11 or newer and pnpm 9 (`corepack enable` gives you the pinned pnpm).
- Postgres 17 with pgvector 0.8, either:
  - **Docker**: `docker compose up -d db` starts it on `localhost:55432` (not 5432, so it doesn't
    collide with a Postgres you already run). With `DATABASE_URL` unset, every command uses it.
  - **Your own**: any Postgres 17 where the `vector` extension is installed and your role may
    `create extension` (the first migration runs it). Set `DATABASE_URL` to an empty database, for
    example `postgres://you@localhost:5432/jobsrag`.

```sh
pnpm install
```

### Path A: no keys

```sh
docker compose up -d db        # or set DATABASE_URL to your own empty database
pnpm dev:setup                 # migrate, load fixtures/corpus/ (199 invented jobs), build word statistics
pnpm eval --corpus fixture     # recall@10, hit@10, MRR over the synthetic gold set; --save appends a row
pnpm dev                       # http://localhost:3000, then search for "data engineer"
```

**Fixture vectors aren't committed** (`fixtures/embeddings/` holds only its README), so step 3 of
`pnpm dev:setup` says "no committed vectors ... skipped", it ends "ready for text search", and a
keyless copy gets **text search only**: vector and hybrid searches fall back to text and say so.
The eval scores text mode only, for the same reason. `pnpm embed --dry-run` shows what
embedding the fixture corpus would cost, without calling Voyage. With no Anthropic key the search
box doesn't turn your sentence into filters; the filter chips still work by hand.

### Path B: your own corpus

**1. Keys.** All optional; each unlocks one thing:

| Variable | Unlocks | Without it |
|---|---|---|
| `VOYAGE_API_KEY` ([Voyage AI](https://www.voyageai.com/), free tokens for `voyage-4`) | vectors: vector and hybrid search | text search only |
| `VOYAGE_TOKEN_CEILING` | required by every command that embeds: the most tokens all runs on this database may total | embedding refuses to start |
| `ANTHROPIC_API_KEY` | the search box reads your sentence into filters (Haiku); the CV match (Opus) | no reading, no match |
| `IP_HASH_SECRET` (`openssl rand -hex 32`) | required with `ANTHROPIC_API_KEY`: rate limits key on a hash of the visitor's IP | the model-backed parts refuse every request |
| `SEARCH_SERVICE_SECRET` (`openssl rand -hex 32`) | required by `pnpm service`, shared with the app | the service won't start |

**2. Env file.** Copy the template and fill what you have:

```sh
cp .env.example .env.local
```

`pnpm dev` and every batch command below (`pnpm db:migrate`, `tenants:sync`, `crawl`, `embed`,
`search`, `service`, `eval`, `dev:setup`) read `.env.local` when it exists, through Node's
`--env-file-if-exists`. A variable already set in your shell wins over the file, so
`DATABASE_URL=... pnpm crawl ...` points one command elsewhere without editing it. When the file is
missing, Node prints `.env.local not found. Continuing without it.`: harmless.

**3. Migrate.**

```sh
pnpm db:migrate                # every table and index; safe to re-run
```

**4. Choose boards and crawl them.** A board is the `{slug}` in `https://jobs.ashbyhq.com/{slug}`.
`pnpm tenants:sync` fills the `companies` table from an open list of Ashby boards (one request to
GitHub), and `pnpm crawl --boards` then fetches only the ones you name:

```sh
pnpm tenants:sync
pnpm crawl --boards ollama,langfuse,tldraw --no-embed
```

A slug that isn't in `companies` stops the crawl before any request, with a message saying so. A
board missing from the open list goes in `seeds/ashby-extra.txt` (one slug per line); run
`pnpm tenants:sync` again and it's known. Start small: a board is often 5 to 50 jobs. Without
`--boards`, `pnpm crawl --limit N` takes N boards from the whole table in a fixed order, and plain
`pnpm crawl` crawls every board (thousands).

**5. Embed.**

```sh
pnpm embed --dry-run           # what it would send and the estimated tokens; no call
pnpm embed --max-tokens 500000
```

A real run refuses to start without `--max-tokens` and `VOYAGE_TOKEN_CEILING`: there is no default
budget, on purpose. For scale, a job came to about 8 chunks of about 128 tokens, so roughly 1,000
tokens a job.

**6. Search from the terminal** (optional, no app needed):

```sh
pnpm run search "machine learning engineer" --limit 5
```

`pnpm run search`, not `pnpm search`: the short form runs pnpm's own registry search.

**7. Start the search service.** In production the app reaches the corpus only through it; locally
it runs next to your database:

```sh
pnpm service                   # listens on 127.0.0.1:8080
```

If port 8080 is taken, set `SEARCH_SERVICE_PORT` (in `.env.local` or the shell) and use that port
in the next step.

**8. Start the app** in a second terminal, pointed at the service:

```sh
SEARCH_SERVICE_URL=http://127.0.0.1:8080 pnpm dev
```

(Or put `SEARCH_SERVICE_URL` in `.env.local`. Leave it unset and the app searches the database in
its own process instead, which also works locally.)

**9. Run a search.** Open `http://localhost:3000/search?q=software%20engineer`, or from a terminal:

```sh
curl -s 'http://localhost:3000/search?q=software%20engineer' | sed 's/<[^>]*>/ /g' | tr -s ' ' \
  | grep -oE '[0-9,]+ best match(es)?|[0-9]+ of [0-9]+ jobs? pass' | head -1
```

The service logs one line per search (`search 371ms: embed … vector … text …`), the time of each
stage. With an Anthropic key, the page first reads your sentence into filters (Haiku, well under a
cent a search) and shows them as chips; on a few boards a filter like "Remote" can leave 0 jobs,
and the page offers to switch it off.

**10. Run the eval.**

```sh
pnpm eval --corpus fixture
```

It scores the search code on the synthetic corpus and its 30 graded questions, in a throwaway
database it creates and drops, so it works the same on every copy, with no keys (text mode only,
until fixture vectors are committed). It does not score
*your* boards: that needs questions whose right answers someone graded by hand in your corpus.
Lesson [06b](docs/lessons/06b-real-snapshot-eval.md) explains the method behind
`pnpm eval:snapshot` and `pnpm eval:pool`.

**Splitting it like production.** To put the database and the service on another machine, run
`pnpm service` there with `SEARCH_SERVICE_HOST=0.0.0.0` behind HTTPS, and point the app at it with
`SEARCH_SERVICE_URL` and the same `SEARCH_SERVICE_SECRET`. `deploy/README.md` is the checklist.

### The agents that built it

The team (CPO, CTO, CMO, a designer and three engineers) comes from the `software-factory` Claude
Code plugin, v0.3.0, not from files in this repo. [`CLAUDE.md`](CLAUDE.md) is the handbook every agent
reads first, and [docs/factory.md](docs/factory.md) explains the setup and how to start a leader
(`claude --agent software-factory:cto`).

## 4. The learning path

One lesson per concept, in `docs/lessons/`, each tagged `lesson-NN` on the commit that completed
it (an incomplete one has no tag yet). The table is the core path; the lessons of the smaller PRs in between (05g, 1d, 7c, …) are in
the same folder.

| # | Lesson | Built in PR | Runs with no keys | Status |
|---|---|---|---|---|
| 01 | [Getting the data: a public API, politely (ETag, diff by hash, safe deletes)](docs/lessons/01-getting-the-data.md) | 2a–3 | Yes | Draft · tag [`lesson-01`](../../tree/lesson-01) |
| 02 | [Chunking: size, overlap, headings](docs/lessons/02-chunking.md) | 4a | Yes | Draft · tag [`lesson-02`](../../tree/lesson-02) |
| 03 | [Embeddings in Postgres: document vs query, dimensions, `halfvec`, HNSW](docs/lessons/03-embeddings-in-postgres.md) | 4 | Yes | Draft · tag [`lesson-03`](../../tree/lesson-03) |
| 04 | [Vector search with filters, and the query that returns 0 rows](docs/lessons/04-vector-search-with-filters.md) | 5 | Yes (stand-in vectors until 4c) | Draft · tag [`lesson-04`](../../tree/lesson-04) |
| 05 | [Keyword search and hybrid: RRF, and why Postgres needs help without IDF](docs/lessons/05-keyword-search-and-hybrid.md) | 5 | Yes | Draft · tag [`lesson-05`](../../tree/lesson-05) |
| 06 | [The unit of the answer is not the unit of retrieval: grouping by job](docs/lessons/06-grouping-by-job.md) | 5 | Yes | Draft · tag [`lesson-06`](../../tree/lesson-06) |
| 07 | [Measuring retrieval: gold set, recall@k, MRR, a frozen corpus, pooling bias](docs/lessons/07-measuring-retrieval.md) | 6 | Yes | Draft · tag [`lesson-07`](../../tree/lesson-07) |
| 08 | [Looking at retrieval before an LLM hides it: the search page and its panel](docs/lessons/08-search-ui.md) | 7 | Yes | Draft · tag [`lesson-08`](../../tree/lesson-08) |
| 09 | [A public LLM endpoint: rate limits, budgets, what to do when the money runs out](docs/lessons/09-limits-and-budget.md) | 8 | Yes | Draft · tag [`lesson-09`](../../tree/lesson-09) |
| 10 | [Query understanding: plain words → filters with structured output](docs/lessons/10-query-to-filters.md) | 9 | Replay | Draft · tag [`lesson-10`](../../tree/lesson-10) |
| 11 | [Grounded answers: citations from `search_result` blocks, refusals, fallbacks](docs/lessons/11-grounded-answers.md) | 10 | Replay | Draft · tag [`lesson-11`](../../tree/lesson-11) |
| 12 | [Running it every day: a schedule, a lock, and an alarm that can't leak](docs/lessons/12-running-it-every-day.md) (the full-size part, from 5,000 to 60,000 jobs, is not written) | 11b | Yes | Coming: the full-size part waits for three good crawl days. First part is a draft · untagged |
| 13 | Measuring answers: does each citation support its claim? | 14 | Replay | Not part of the launch |

Every lesson uses the same five headings: [docs/lessons/TEMPLATE.md](docs/lessons/TEMPLATE.md).

## 5. Eval results

Every saved run is a row in [docs/eval-results.md](docs/eval-results.md) (and `eval/results.json`),
shown on the app's `/eval` page: the synthetic `fixture` series anyone can reproduce with
`pnpm eval --corpus fixture`, and the `snapshot` series over a frozen set of real ads.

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
