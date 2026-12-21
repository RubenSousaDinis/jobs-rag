<!--
CMO note (remove before publishing). Rewritten from the CTO's technical draft in the voice of
rubensousadinis.github.io/content/posts/software-factory.md. Everything from the frontmatter down
drops into content/posts/ as is.

Before it can go out:
1. The repository must be public: every PR link and the whole "Fork it" section depend on it (#189).
2. Three gaps in the repo make the fork steps harder than the post says; filed for the CTO (see PR).
   The post states them plainly instead of hiding them.
3. Set the date to the day you publish.

No outages or incidents, per your direction. The database host stays "my own hardware".
Ready for the CEO to publish, on rubensousadinis.github.io, then linked from LinkedIn and Show HN
at launch.
-->
---
title: "Search every Ashby job by meaning: how it's built, and how to build your own"
description: "Nine days, 151 merged pull requests, all written by Claude agents. The architecture of jobs-rag, the four pieces worth stealing, what lost in the eval, and how to fork it."
date: 2026-12-21
---

[Last week](/blog/software-factory) I wrote about the company: seven Claude Code agents with me as the CEO. This post is about what it built.

jobs-rag is a search engine over open jobs at companies that hire through Ashby. You describe a job in plain words, or paste your CV, and every match comes back with its reasons quoted from the ad. I didn't write the code. In nine days the agents merged 151 pull requests, and it launches on 15 January.

Below: what it does, how it's put together, four pieces of code I think are worth stealing, the numbers that lost, and how to fork it and point it at your own companies.

## What it does

Two things.

**Search in plain words.** Type "remote staff backend in the EU, €120k+". A small model turns that into filter chips (workplace, region, salary floor, seniority, function, how recent) that you can edit. A hybrid search returns one card per job, with the matching passages marked and a link to the Ashby apply page. Editing a chip never calls a model.

**Match your CV.** Paste it, or pick a PDF, which is read into text in your browser and never uploaded as a file. You get up to 8 jobs, each with a verdict and 2 to 4 reasons. Each reason pairs a fact from your CV with a requirement from the ad, and the requirement is a quote you can tap to see in the ad.

No chat, no accounts, no alerts. If the results are wrong, you edit the chips.

I'm building it mainly to learn, and so others can learn from it too. I wanted a RAG product that is live, measured and public (my last one had 583 chunks and one user), and the repo is a course: every PR ships a lesson on the RAG concept it built, and there are more than 40 so far. And I want it to be useful to anyone looking for a job, not just me.

## Who built it

The short version of last week's post: a CPO decides what gets built, a CTO decides how, and engineers do one pull request each in their own git worktree. The CTO merges only on evidence: commands it re-ran, screenshots, eval rows, and **break-it tests**, where it deletes the line a PR is about and checks that a test goes red.

Some numbers from nine days, from `gh` and the CTO's log:

- **151 merged PRs**, 12 to 20 December. 28 of them are the leaders' own state and log updates. The busiest days had 32 merges each.
- **Review rounds**, for the 43 PRs where the log records them: 17 merged on the first round, 23 needed a second, one a third, and two were rejected once before they merged.
- **A typical engineer PR** takes 50 to 110 tool calls, 15 to 25 minutes and 100k to 250k tokens.

The reasons PRs got sent back are the useful part. A crawler where a board that died kept its ETag and could stay empty forever. A rate-limit refund whose two conditions could be deleted without any test noticing. A public eval number that didn't say it was a floor. And an engineer who squashed its commits with `git reset --soft` after `main` had moved, which quietly undid another merged PR. A `git diff --stat` caught that one.

The CTO logs its own mistakes too. My favourite: a break-it loop that ran zero tests, because zsh doesn't split `$T` into words. It noticed because the count said 0 of 0. Its note to itself after another one, where it wrote that the screenshots matched before opening any: *"Look first, write second."*

## The architecture

```
Ashby public job boards (3,568 boards)
   │  daily crawl: fetch, diff, delete what was unlisted
   ▼
chunk by heading (median ~1,000 characters, repeats the previous paragraph)
   │
   ▼
Voyage voyage-4 embeddings (512 dimensions, stored cut to 256)
   │
   ▼
Postgres + pgvector, on my own hardware
   │  a small search service is the only way in
   ▼
Next.js on Vercel ── Haiku: query → filters, CV → search profile
                  └─ Opus: the match answer, with citations
```

After the first full crawl: **57,536 jobs and 486,137 chunks**, all embedded, 2.5 GB on disk.

Everything has to be free, and that decided the shape. Neon's free tier is 1 GB and the corpus is 2.5 GB, so the database runs on hardware I already own, behind a search service. The app on Vercel only talks to that service. Nobody signs in, so there are rate limits per address and for the whole site, and every model call goes through a ledger with hard caps: **$2 a day, $40 a month**.

## Four pieces worth stealing

Each one is a short excerpt from `main`, with the PR that built it and its lesson.

### 1. Hybrid search: fuse by rank, not by score

Vector search gives you cosine distances, where lower is better. Postgres full-text search gives you `ts_rank_cd` scores, where higher is better and there's no ceiling. You can't add those two numbers, so don't. Use only each chunk's rank in each list: its score is the sum of 1 / (60 + rank) over the lists it appears in.

```ts
// src/lib/rag/fuse.ts
export const RRF_K = 60;

export function rrf<T extends { id: number | string }>(lists: readonly (readonly T[])[], k = RRF_K): Fused<T>[] {
  const byId = new Map<number | string, Fused<T>>();
  lists.forEach((list, l) => {
    list.forEach((item, i) => {
      let entry = byId.get(item.id);
      if (!entry) {
        entry = { item, score: 0, ranks: lists.map(() => null) };
        byId.set(item.id, entry);
      }
      entry.ranks[l] = i + 1;
      entry.score += 1 / (k + i + 1);
    });
  });
  // ...then sort by score, with ties broken by the best single rank, then the id
```

A chunk ranked 3rd by both searches beats one ranked 1st by one search and missing from the other. Two different kinds of search agreeing is worth more than one strong opinion.

The less obvious part: both sides take 200 chunks before fusing. You retrieve chunks but you show jobs, so the fused chunks are grouped by job (best chunk wins) and only then cut to 20 cards. Cut early and one long ad eats all your slots. The same function fuses the three searches behind a CV match. A third list was added later for rare words: "backend engineer ruby remote" used to return no Ruby job, because "ruby" was drowned out by the common words around it.
[PR 5](https://github.com/RubenSousaDinis/jobs-rag/pull/17) · lessons 05 and 06

### 2. A CV match that cites a sentence, not a page

The match sends Opus one `search_result` block per job, with citations turned on, and the CV after them. Block 0 is a facts line the site writes (title, company, location, pay). Every block after that is one sentence of the employer's ad. So when the model cites, it can only cite a sentence, and the page highlights exactly that sentence.

```ts
// src/lib/llm/match/answer-request.ts
/** One job as a search result: the facts first (block 0), then the ad's sentences (blocks 1..n). */
export function searchResultFor(job: MatchJob): SearchResultBlock {
  return {
    type: "search_result",
    source: jobSource(job.card.jobId),
    title: resultTitle(job),
    content: sentBlocks(job).map((b) => ({ type: "text" as const, text: b.text })),
    citations: { enabled: true },
  };
}
```

Each reason is written as "CV: one fact from the CV. Job: the requirement it meets", with the ad cited after "Job:". The parser treats the whole answer as untrusted. A section for a job that wasn't sent is dropped. A citation whose index or source doesn't match is dropped. A citation of block 0 is labelled as the site's words, never the employer's.

Moving from passage citations to sentence citations cut the median cited text from 673–927 characters to 109–151, on five synthetic CVs, at about $0.07 a match.
[PR 10a](https://github.com/RubenSousaDinis/jobs-rag/pull/38), [PR 10h](https://github.com/RubenSousaDinis/jobs-rag/pull/78) · lessons 10h and 11

### 3. An eval with three numbers and rows nobody edits

Every retrieval change is scored by `pnpm eval` against a gold set: each query lists the job ids that are right answers. Scoring is a pure function of the ranked cards:

```ts
// eval/score.ts, scoreQuery
  const ranks = q.answers.map(rankOf);
  const found = ranks.filter((r) => r !== null && r <= k).length;
  const first = cards.findIndex((card) => card.some((id) => q.answers.includes(id)));
  return {
    recall: q.answers.length === 0 ? 0 : found / q.answers.length,
    hit: found > 0,
    reciprocalRank: first === -1 ? 0 : 1 / (first + 1),
    // ...plus the ranks themselves, for the report
  };
```

Three numbers, because each one hides something the others show. Recall@10 is the share of all right answers in the top 10. Hit@10 is the share of queries with at least one, which is forgiving. MRR rewards a right answer at rank 1 over rank 5. A query with no answers throws instead of scoring 0, because a 0 reads like the search failed when it's the gold file that's wrong.

Every saved run is a row in `docs/eval-results.md` and on a public `/eval` page, and rows are never edited.
[PR 6a](https://github.com/RubenSousaDinis/jobs-rag/pull/25) · lesson 07

### 4. Put the timeout around the step, not the call

A timeout on the Voyage request isn't a timeout on the step that contains it. Embedding a query also reads and writes a cache row in Postgres, and either can wait on a lock. So the search puts one deadline around the whole step, combined with the caller's abort:

```ts
// src/lib/rag/search.ts
  const embedStepSignal = () => {
    const deadline = AbortSignal.timeout(QUERY_EMBED_TIMEOUT_MS);
    return deps.signal ? AbortSignal.any([deps.signal, deadline]) : deadline;
  };
```

and every await in the step races it, so it stops waiting even on work that ignores the signal:

```ts
// src/lib/rag/query-cache.ts
function untilAborted<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}
```

The cache read is cancelled in Postgres, not just abandoned, so it doesn't hold a connection the rest of the search needs. The write only gets waited on while there's time left, because a late write costs one future cache miss and nothing else. It merged on the first round, and five break-its each turned one to four tests red.
[PR 5s](https://github.com/RubenSousaDinis/jobs-rag/pull/186) · lesson 5s

## The numbers, including what lost

**On a synthetic corpus** (199 jobs at 20 invented companies, 30 queries, no keys needed): recall@10 96.5%, MRR 0.904. That looks better than reality, because the corpus is ours and clean.

**On real ads**, I froze 179 boards (4,190 jobs) and graded the cards myself: 71 grades so far. The first real row: **the right job in the top 5 for 49.3% of answers, at least one right job in the top 5 for 80% of questions, MRR 0.741.** The 49.3% is a floor: 22 of the 71 cards aren't graded yet, and if they were all right it would be 78.7%.

**Speed**, on the full corpus: a plain search takes 327 ms at the median and 688 ms at p95. A CV match takes 11 to 21 seconds and costs $0.05 to $0.09.

What lost, kept on purpose because the repo is a course:

- **256 dimensions instead of 512.** Halving the stored vectors shrank the index from 577 MB to 352 MB. On the graded set, 512 scores 68.0% / 93.3% / 0.817 against 256's 49.3% / 80.0% / 0.741, and 5 of 50 right jobs fell out of the top 10. Whether 256 loses overall waits on 28 more grades. [PR 6d](https://github.com/RubenSousaDinis/jobs-rag/pull/191)
- **Ranking old ads lower.** Demoting ads older than 180 days dropped MRR from 0.904 to 0.844, because every answer that moved down was an old right answer. It's held, not merged. [PR 5q](https://github.com/RubenSousaDinis/jobs-rag/pull/171)
- **Query parsing.** The query → filters prompt gets 269 or 270 of 270 fields right, depending on the run. Run-to-run noise was as big as the one change I adopted, which is worth knowing before you trust a one-field win.
- **Reranking and contextual retrieval** didn't win in my previous project, so they're out of scope here.

What I can't claim yet: the quality of the match answers isn't measured, only retrieval is. And you can rerun the synthetic numbers, but not the real-ads ones, because the snapshot holds real ads that I can't commit.

## What it costs

- **Claude Code** runs on my subscription. The app's own model calls come out of included API credits, capped at $40 a month. A query parse costs about $0.0004.
- **Voyage** free tokens: 200M for `voyage-4`. Embedding the whole corpus took 48.5M tokens over about 27 hours. The running total is about 64M. I added a card on 16 December because without one the rate limit (about 8,000 tokens a minute) would have finished the embed on the 21st. With it, it ran at about 60,000 a minute and finished on the 17th. Usage past 200M would now be billed, so the agents stop and ask me before 150M.
- **Hosting**: Vercel Hobby, Neon Free for the app's small database, GitHub Actions free minutes, and hardware I already own.

## Fork it and build your own

You need Node 22.11 or newer, pnpm 9 and Docker. The repo's `docker-compose.yml` starts Postgres with pgvector on port 55432, so it won't collide with one you already run.

**1. Run it with no keys.** This loads the synthetic corpus and scores the search against its gold set, for $0:

```sh
pnpm install
docker compose up -d db
pnpm dev:setup                 # migrate, load the fixture corpus, build word statistics
pnpm eval --corpus fixture     # recall@10, hit@10, MRR; --save appends a row
pnpm dev                       # http://localhost:3000
```

With no keys you get text search only. The fixture vectors aren't committed yet, so vector and hybrid search need a Voyage key.

**2. Add keys.** Copy `.env.example` to `.env.local` and set `VOYAGE_API_KEY`, `ANTHROPIC_API_KEY` and `IP_HASH_SECRET` (`openssl rand -hex 32`; without it the model-backed endpoints refuse every request). `pnpm dev` reads `.env.local`. The batch scripts below don't, so export the variables in your shell first, and set `VOYAGE_TOKEN_CEILING` too: it's the most tokens all runs against this database may spend, so a typo can't burn your free tier.

**3. Crawl some boards and embed them.**

```sh
pnpm tenants:sync              # fill the companies table with Ashby board slugs
pnpm crawl --limit 20 --no-embed
pnpm embed --dry-run           # what it would send and the estimated tokens, no call
pnpm embed --max-tokens 2000000
```

A real embed refuses to run without `--max-tokens`. There's no default budget on purpose.

For scale: the full corpus averaged about 128 tokens a chunk and 8 chunks a job. A 200-board pilot came to 4,191 jobs and about 4.3M tokens, roughly 2% of Voyage's free tier.

**4. Point it at your own companies.** `pnpm tenants:sync` reads an open list of Ashby tenants plus any slugs you add to `seeds/ashby-extra.txt`, one per line (the `{slug}` in Ashby's public job board URL). Be aware that `pnpm crawl --limit N` picks N boards from the whole table in a fixed order, not the ones you added. To crawl only yours today, skip `tenants:sync` and insert your slugs into the `companies` table yourself.

**5. Split it like production.** Locally the app searches the database in its own process. To put the database and search service on another machine, run `pnpm service` next to the database and point the app at it with `SEARCH_SERVICE_URL` and a shared `SEARCH_SERVICE_SECRET`. `deploy/README.md` is the checklist for both sides.

To measure your own corpus you need your own graded questions. The real-ads eval (`pnpm eval:snapshot`, `pnpm eval:pool`) is built around a frozen snapshot you grade by hand, and lesson 06b explains the method.

**And the agents.** The setup that wrote all this is in the repo too. `CLAUDE.md` is the handbook every agent reads first: roles, how work moves through GitHub labels, the PR format and the hard rules. `docs/company/factory-log.md` records every PR's review rounds and spend, which is the closest thing to a manual. To run the same team on your own idea:

```bash
claude plugin marketplace add mattpocock/skills
claude plugin install mattpocock-skills@mattpocock

claude plugin marketplace add RubenSousaDinis/software-factory
claude plugin install software-factory@software-factory
```

Then run `/factory-init` in your repo and start with `claude --agent software-factory:cpo`.

## What's left before 15 January

The crawl has to run green three days in a row, so the corpus is fresh every morning. I owe 28 more grades to settle 256 against 512. The CPO still has to walk search, the CV match and PDF upload on the deployed app, at phone and desktop widths, light and dark. Then the app and the repo go public together, with the first seven lessons final.

If you fork it, I want to know where the steps above broke for you. That's the one thing the agents can't test.
