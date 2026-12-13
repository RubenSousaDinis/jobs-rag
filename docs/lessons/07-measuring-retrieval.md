> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 07. Measuring retrieval

> Not tagged yet: the `lesson-07` tag lands with PR 6b, when the real snapshot's numbers exist.
> This draft covers the half that needs no keys: the harness and the synthetic corpus.

## The concept

A search change "looks better" on the three queries you tried. That is not a measurement. A
measurement is a fixed list of queries, each with the jobs that are right answers, written down
**before** you look at any result, and a number computed the same way every time.

Three numbers, at job level, because a person wants jobs, not chunks (lesson 06):

- **recall@10**: of all the right answers, the share that made the top 10 cards. The headline.
- **hit@10**: the share of queries with at least one right answer in the top 10. Forgiving.
- **MRR**: the mean of 1 / (rank of the first right card). Rank 1 scores 1, rank 4 scores 0.25.
  It sees what recall can't: a right answer at 1 beats one at 9.

Worked example, query E06 "SOC 2", three right answers: they came back at ranks 3, 1 and 2. All three
are in the top 10, so recall is 3/3; the first right card is at rank 1, so its MRR term is 1.

One rule carried from the earlier project (vagas): **the gold set does not change after a result has
been seen.** If you edit the answers once you know what the search returns, the eval starts measuring
your tuning, not the search. A changed gold set gets a new version and starts a new series of rows.

## What was built

- [`eval/gold-fixture.ts`](../../eval/gold-fixture.ts): 30 queries over the synthetic corpus, in the
  four groups of the spec: 10 by meaning, 8 exact terms, 6 with structured filters, 6 written as a CV
  paragraph. 57 right answers. Committed in its own commit before the eval ran once.
- [`eval/score.ts`](../../eval/score.ts): the scoring, pure functions, ported from vagas.
- [`eval/run.ts`](../../eval/run.ts) and [`scripts/eval.ts`](../../scripts/eval.ts): `pnpm eval
  --corpus fixture` loads the corpus into a throwaway database, runs every query through the
  production `search()`, prints each answer's rank, and with `--save` appends a row to
  [`docs/eval-results.md`](../eval-results.md).
- [`eval/run.test.ts`](../../eval/run.test.ts): the CI gate. A PR that lowers fixture recall fails.
- PR: 6a

## What was measured

**Fixture corpus, text mode, measured** with `pnpm eval --corpus fixture` (gold version
`8c6b97bdc810`, five runs, identical output each time):

| Group | Queries | recall@10 |
|---|---|---|
| meaning | 10 | 92.9% |
| exact-term | 8 | 100.0% |
| filter | 6 | 84.6% |
| cv | 6 | 100.0% |
| **All** | **30** | **94.7%** (hit@10 93.3%, MRR 0.812) |

Vector and hybrid have no row yet: the corpus' vectors arrive with PR 4c.

Two queries failed outright, and both are lessons:

- **M10 "check whether secondhand designer handbags are genuine"**: the right ad is written in
  French. Text search has no shared word to find, and the company's six English ads, which mention
  handbags and authentication in their "about" section, crowd the list instead. Not in the top 20.
- **F01 "senior software engineer", remote, EU, senior, ≥ €120k**: the filters pass exactly the two
  right jobs, and the search returned **nothing**. "senior" (in 13.6% of chunks) and "engineer"
  (36.7%) are dropped as too common (lesson 05's 10% rule); "software" (9.99%) is kept, and neither
  right ad says "software". With the rule at 5% instead, "software" is dropped too, the search keeps
  all three words, and both jobs come back at ranks 1 and 2 (overall recall 98.2%, measured with
  the rule edited by hand, not committed). One query is not a reason to retune: the 10% came from
  vagas' measurement and must be re-measured on real ads (PR 6b). PR 5d fixed it without retuning:
  inside a filter that passes few jobs, the dropped words get a second pass (lesson 05). Fixture
  text recall@10 went from 94.7% to 98.2%, with F01's two jobs at ranks 1 and 2 and no other query
  moving.

## What these numbers don't say

- **They are text mode only.** The question the eval exists to answer, "what does hybrid add?", has
  no fixture answer yet.
- **The corpus is ours, and small.** We wrote every ad, so they are cleaner than real ones, and
  there are 199 jobs, at most 16 per company apart from one board of 30 near-identical ads. Text search found 9 of the 10 "meaning" queries, but
  often by finding the right **company**, not the right role. For M05 (crop insurance after a
  drought) the kept words were "crop", "farmer", "insur" and "quick"; the top three cards were
  saltmarsh ads whose best chunk is the shared "About Saltmarsh" section, and the three right
  answers came 3rd, 4th and 8th. With about ten ads per company, the right one lands in the top 10
  anyway. On real data, where a company can have hundreds of ads, that luck runs out. The meaning
  group was meant to be hard for text; on this corpus it isn't. That is a finding about the gold
  set, not a win for text, and harder meaning queries would start a second series.
- **No pooling bias, but labeller bias.** Pooling (label only what some search returned) can't
  credit a right job that no mode found. Here every ad was read, so that bias is gone. What's left
  is one labeller's judgement of "right"; the near misses and why they were left out are written next
  to each query.
- **The real snapshot's numbers will be lower.** That is expected and will be shown side by side.

## Pitfalls

- **A degraded search is not a vector result.** Without vectors, `search()` quietly falls back to
  text and says so in its result. The harness refuses to score such a run as "vector": a row that
  lies about its mode is worse than no row.
- **Never the shared database.** The eval loads the corpus into `jobsrag_test_eval_*` and drops it;
  it checks the connected database's name before writing and refuses anything else.
- **Recall per answer, not per query.** "Thistlecove" has seven right answers and weighs seven times
  a one-answer query. That was chosen (each right job is one a person wanted), and it changes the
  number: say which one you report.

## Try it

```sh
docker compose up -d db
pnpm eval --corpus fixture --mode text
```

Find F01 in the output. Then open `src/lib/rag/search.ts`, change `MAX_DF` from `0.1` to `0.05`, and
run it again. F01 is fixed. Now look at C01: one right answer moved from rank 2 to 5. Is the new rule
better? On what evidence would you change it for everyone?
