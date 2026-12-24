> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5q. Old ads rank a little lower, and the eval says what that costs

> Code at tag [`lesson-5q`](../../../../tree/lesson-5q). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Relevance and freshness are different questions. A job ad posted eight months ago can match a query
perfectly and still be a bad result: the role is often filled, or the board forgot to close it. On
the pilot corpus 12% of ads are older than 180 days (spec §19 Q7, *measured*). PRD 008 asks for those
ads to rank lower than equally relevant newer ones, never to disappear.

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

- [`src/lib/rag/group.ts`](../../../../blob/lesson-5q/src/lib/rag/group.ts): `STALE_AFTER_DAYS`
  (180), `STALE_FACTOR` (0.9) and `demoteStale`, a pure function that re-sorts the cards. A card is
  old only when every retrieved copy has a date older than 180 days: one copy reposted last week in
  another city means the ad is live, and a missing date is no evidence of age. The sort is stable,
  so fresh cards keep their order.
- [`src/lib/rag/search.ts`](../../../../blob/lesson-5q/src/lib/rag/search.ts): `search()` calls it
  after copies collapse and **before** the cut to 20, over every card retrieved (up to ~400 jobs).
  Applied after the cut, an old card could only shuffle inside the page; applied before, it can fall
  off and a newer card can come in. The dates were already in the row the search reads for every
  hit, so it costs no query. The clock is the one "posted within N days" uses, so tests and the eval
  pin it.
- The card keeps its fused score. The card's note adds the two ranks up to that score, and a
  multiplied score would break the sum. The "under the hood" panel says what else moved the order
  (`fusionText` in `src/lib/ui/copy.ts`).
- [`src/lib/rag/search-stale.test.ts`](../../../../blob/lesson-5q/src/lib/rag/search-stale.test.ts):
  six tests at the `search()` seam on the fixture corpus, with every job first made fresh so the
  starting order is the order before any demotion.
- The CV match page goes through the same search service, so it inherits the rule with no change.
- PR: #171 (issue #166).

## What was measured

The fixture eval (30 questions, 57 right answers, text mode, the corpus' own clock of 2026-12-10).
recall@5 is not a column of the saved row; it is counted from the row's per-question ranks.

| Variant | recall@5 | recall@10 | hit@10 | MRR | Old cards in all top 10s | Measured / estimated | Command |
|---|---|---|---|---|---|---|---|
| Before (no demotion) | 51/57 (89.5%) | 96.5% | 96.7% | 0.904 | 16 of 209 | measured | `pnpm eval --corpus fixture` (row 771bc2e) |
| **Chosen: factor 0.9** | 50/57 (87.7%) | 98.2% | 96.7% | 0.844 | 9 of 209 | measured | `pnpm eval --corpus fixture --save` (row 691eb51) |
| Gentler: factor 0.95 | 51/57 (89.5%) | 98.2% | 96.7% | 0.865 | 15 of 209 | measured | variant switch, not saved |
| Harsher: factor 0.8 | 47/57 (82.5%) | 96.5% | 96.7% | 0.829 | not counted | measured | variant switch, not saved |
| Harsher: factor 0.5 | 47/57 (82.5%) | 91.2% | 93.3% | 0.826 | not counted | measured | variant switch, not saved |
| Partition (factor 0) | 47/57 (82.5%) | 91.2% | 93.3% | 0.826 | 2 of 209 | measured | variant switch, not saved |

**The chosen rule lost on the eval's top-5 numbers**: recall@5 fell by one answer and MRR by 0.060.
That is reported as a loss, not tuned away. The factor was picked from the rank arithmetic above
before the eval ran; 0.95 keeps recall@5 level, but choosing it because it passes would be fitting
the factor to 30 questions.

Why the loss is the rule working, not breaking: the gold set was labelled without regard to age, and
6 of its 57 answers are ads older than 180 days. Every answer that moved down is one of those six
(C02's second answer from rank 2 to 8, M02's second from 1 to 5, four others by one place). No
fresh answer moved down; five moved up by one place, M05's third back into the top 10 (rank 11 to 10).
Split by age, fresh answers in the top 5 stayed at 45 of 51 for every variant; old answers in the top
5 went from 6 of 6 to 5 of 6. The split was computed after seeing the result, from the same run,
without touching the gold set. A fair eval of this feature needs questions where freshness is part of
being right, which the fixture set doesn't have.

The harsher variants lost for real: they pushed old right answers out of the top 10 entirely, which
is "removed" in practice for anyone who doesn't scroll.

## Pitfalls

- **Writing dates into `chunks` changed the text search's results.** The first version of the test
  aged a job in both `jobs` and `chunks`, and tests that changed nothing failed. Every `update` leaves
  a dead index entry, and the text side sizes its candidate tiers from the index (PR 5h), so its hits
  moved. The rule reads `jobs.published_at` only, so the test now writes only there.
- **Copies have different dates.** One ad posted in eight cities is eight postings with eight dates.
  Judging the card by its displayed copy alone would call a live ad old. The PR 7f age label shows
  the card's own date, so a card can rank as fresh while its label says "8 months": a known gap.
- **The order no longer follows the shown scores.** A demoted card can sit below a card with a
  lower score. The panel sentence says so; the card itself doesn't yet.

## Try it

Make every ad in the fixture fresh, then age the top card of "engineer" and watch where it lands.

```sh
pnpm exec vitest run src/lib/rag/search-stale.test.ts
```

Then change `STALE_FACTOR` in `src/lib/rag/group.ts` to 0 and run the test again: the "much more
relevant" test fails, because a partition sends the best match below every fresh card. Put it back to
0.9 and run `pnpm eval --corpus fixture`: the numbers in the table above should come back exactly.
