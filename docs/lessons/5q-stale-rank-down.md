> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5q. Old ads rank a little lower, and the eval says what that costs

> Code at tag [`lesson-5q`](../../../../tree/lesson-5q). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Relevance and freshness are different questions. A job ad posted eight months ago can match a query
perfectly and still be a bad result, because the role may be filled. In our first real corpus, 12% of ads
were older than 180 days (measured). [PRD 008](../product/prd/008-job-age-and-newest.md) asks for those ads
to rank lower than equally relevant newer ones, never to disappear.

There are three ways to say "lower" after a ranker has done its work:

- a **tie-break**: freshness only decides between exactly equal scores;
- a **partition**: every fresh result first, then every old one;
- a **score factor**: an old result ranks by its score times a number below 1.

A tie-break does almost nothing here: reciprocal rank fusion (RRF) gives each passage 1/(60 + rank),
so two jobs rarely share a score exactly. A partition does too much: an old ad that is the only exact
match for "OCaml compiler" would rank below any fresh ad that shares a common word. The factor is the
middle ground, and its size can be read in ranks. With a factor of 0.9, an old card at rank r ties a
fresh one at rank (60 + r) / 0.9 − 60: the first card gives up about 7 places, the 20th about 9. So
it gives way to fresh cards that matched about as well, and stays above much weaker ones.

## What was built

- [`group.ts`](../../../../blob/lesson-5q/src/lib/rag/group.ts): `demoteStale`, a pure function that
  re-sorts the cards. A card is old only when every copy found has a date older than 180 days: one copy
  posted last week in another city means the ad is live, and a missing date proves nothing.
- [`search.ts`](../../../../blob/lesson-5q/src/lib/rag/search.ts): `search()` calls it **before** the cut
  to 20 cards, so an old card can fall off the page and a newer one come in. The dates were already in a
  row the search reads, so it costs no query. The CV match uses the same search and gets the rule too.
- The card keeps its own score, because its note shows how that score adds up. The "under the hood" panel
  says what else moved the order.
- [`search-stale.test.ts`](../../../../blob/lesson-5q/src/lib/rag/search-stale.test.ts): six tests through
  `search()`. Every job is first made new, so the starting order is the order without the rule.
- [`by-age.ts`](../../../../blob/lesson-5q/eval/by-age.ts): the eval now splits its top 5 by the age of the
  ad, and `--stale-factor` runs it with another factor (1 is no rule).

Issue: [#52](https://github.com/RubenSousaDinis/jobs-rag/issues/52).

## What was measured

The fixture eval: 30 questions, 57 right answers, word search only, on the corpus' own date
(2026-12-10). All values are measured. Every row is `pnpm eval --corpus fixture --stale-factor <n>`.

| Factor | Right in top 5 | ≤ 180 days | > 180 days | recall@10 | MRR | Old cards in top 10s |
|---|---|---|---|---|---|---|
| 1 (no rule) | 51 of 57 | 45 of 51 | 6 of 6 | 96.5% | 0.904 | 16 of 209 |
| 0.95 | 51 of 57 | 45 of 51 | 6 of 6 | 98.2% | 0.865 | 15 of 209 |
| **0.9 (chosen)** | 50 of 57 | 45 of 51 | 5 of 6 | 98.2% | 0.844 | 9 of 209 |
| 0.8 | 47 of 57 | 45 of 51 | 2 of 6 | 96.5% | 0.829 | 6 of 209 |
| 0.5 | 47 of 57 | 45 of 51 | 2 of 6 | 91.2% | 0.826 | 2 of 209 |
| 0 (partition) | 47 of 57 | 45 of 51 | 2 of 6 | 91.2% | 0.826 | 2 of 209 |

**The rule failed the bar we had set.** PRD 008 said the top-5 relevance must not drop. It dropped by one
answer, and MRR by 0.060. We chose 0.9 from the arithmetic above before running the eval. 0.95 passes,
but picking it for that reason would fit the factor to 30 questions, and it barely moves old ads.

**So we changed the bar, after seeing the result.** It now covers only right answers posted 180 days ago
or less. The reason: the old bar contradicted the feature. The questions were labelled without looking
at age, so six right answers are old ads, and moving old ads down is what the rule is for. All six moved
down; no newer answer did. The PRD says when and why the bar changed, because a bar moved after the
result is weaker evidence than one set before. The real test is still to come: counting old ads in the
top 10 on the live site. If they don't fall, or a newer right answer drops, the rule comes out.

The numbers can't say whether people prefer the new order. That needs questions where being recent is
part of being right, and this set has none.

## Pitfalls

- **Writing dates into `chunks` changed the search's results.** Every `update` leaves a dead index entry,
  and the text side sizes its groups from the index, so tests that changed nothing failed. The rule reads
  only `jobs.published_at`, so the test writes only there.
- **Copies have different dates.** The age label shows the card's own date, while the rule looks at all
  copies. So a card can rank as new while its label says "Posted 8 months ago": a known gap.
- **The order no longer follows the shown scores.** An old card can sit below one with a lower score.
  The panel says so; the card doesn't.

## Try it

```sh
pnpm exec vitest run src/lib/rag/search-stale.test.ts
pnpm eval --corpus fixture --stale-factor 1
pnpm eval --corpus fixture
```

Compare the last two outputs: which answers moved, and how old are they? Then change `STALE_FACTOR` in
`src/lib/rag/group.ts` to 0 and run the tests again. The "much more relevant" test fails, because a
partition sends the best match below every newer card.
