> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 06d. The first real row: which number a pooled gold set can carry, and what 256 dimensions cost

> Code at tag [`lesson-06d`](../../../../tree/lesson-06d). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

**A gold set made by pooling can only measure what was pooled.** In the slim round (lesson 06b), one
person graded the top 5 jobs of one search (hybrid) for 15 questions. Every job graded right is
therefore in hybrid's top 5 by construction, so hybrid's recall@10 is 100% whatever the search does.
A 100% you get by construction measures nothing, and on a public page it misleads.

What those grades can measure is **precision at the depth that was graded**: of the jobs a person
sees in the top 5, how many were worth seeing. On `/eval` it's called "right in the top 5". MRR
(where the first right job sits) and hit@5 (did any right job show up at all) come next to it.

Three choices sit inside that number, and each one changes it:

- **Averaged per question**, so each question weighs the same, as hit and MRR do.
- **Out of what was shown.** F01, a filtered search, returns a single job. A person saw one card,
  not five, so its share is 1 ÷ 1, not 1 ÷ 5.
- **A question with no right job stays in, at 0.** E10 ("Remote Ruby Engineer") had five cards, all
  graded 0. With only hybrid's cards graded, "the corpus has no such job" and "the search missed
  them" look the same. Dropping E10 would flatter the search.

## What was built

- `pooledMetrics(perQuery, top)` in `eval/results.ts` computes the headline from the saved ranks
  alone. It is unit-tested against hand-worked numbers, including a question with no right answer
  and one with a single card returned.
- Saved rows can carry a `pooled` marker (`{ round, mode, top, dimensions }`). A pooled row must
  carry its per-question ranks, because the page computes the headline from them. Older rows still
  parse.
- `pnpm eval --corpus snapshot --mode hybrid` reads the labelled round from the labels (slim while
  only the 15 slim questions are labelled), prints the pooled headline, and with `--save` saves a
  marked row.
- On `/eval`, the real series comes first. Its headline is right in the top 5, MRR and hit@5, each
  "on 15 questions". It has a worked example built from ranks alone (real ads can't be shown) and no
  per-kind table: three questions a kind are too few.
- `--dims 256|512` runs the same search at either size. The pilot's `eval.chunks` still holds
  Voyage's 512 values. The search's eval-only `vectors` variant searches them as stored, or cuts both
  sides at query time exactly as PR 1g does: `toStoredVector` for the query, and migration 0004's
  `l2_normalize(subvector(embedding, 1, 256))` for the chunks. An HNSW index on that expression lets
  the 256 run walk a graph, as the deployed search does. The 512-d vectors are never rewritten.

## What was measured

Same 15 questions, same 71 grades, hybrid, frozen snapshot (4,190 jobs), $0 (every query vector
was cached):

| | right in the top 5 | hit@5 | MRR | recall@10 of the graded-right jobs | unjudged cards in the top 5 |
|---|---|---|---|---|---|
| 512 (as the pool was made) | 68.0% | 93.3% | 0.817 | 100% | 6 of 71 |
| **256 (deployed, saved)** | **49.3%** | **80.0%** | **0.741** | 90% | 22 of 71 |

"Right in the top 5" is the average of the 15 questions' own shares, so it isn't the share of the 71
cards: that is 66.2% (47 of 71) at 512 and 46.5% (33 of 71) at 256. A question with fewer than five
cards counts as much as one with five.

**256 loses on every number we can measure.** It pushed 5 of the 50 jobs graded right out of the top
10, mostly on questions by meaning (M01's five right jobs went from ranks 1–5 to 9, 13, 19 and two
not returned). MRR fell from 0.817 to 0.741.

**How much it loses on precision isn't settled.** The grades are 512's pool, so every new card 256
brings into its top 5 was never graded and counts as wrong: 22 of its 71 cards, against 6 for 512.
If every unjudged card were right, the upper bounds would be 78.7% for 256 and 76.0% for 512. The
measured ranges overlap. Grading those 28 cards (a few minutes) would settle it. Until someone
grades them, the honest reading is: 256 ranks the jobs graded right lower, and it may or may not
show fewer right jobs.

The 6 unjudged cards at 512 matter too. They mean today's search at 512 doesn't reproduce the pool
of 12-17 exactly: search changes since then (PR 5j onwards) moved a few cards.

### Saying it on the page (review round 1)

A number measured on another search's grades has to say so where it's shown, not only in a PR.
The saved row now carries the facts: per question, how many of its top-5 cards nobody graded
(`unjudged`), and the size the graded search ran at (`pooled.gradedDimensions: 512`). Next to the
headline, `/eval` reads them back as "This number is a floor": the grades were made at 512, the
row is the deployed 256, 22 of its 71 cards were never graded, so the number lies between 49.3% and
78.7%. One more line explains the denominators: 15 questions, E10 counts as 0, and F01 shows one
job, hence 71 cards, not 75. Because the counts come from the row, a later run that grades the
missing cards will tighten the range on its own. The first row was saved without these counts and
saved rows are never edited, so a second row with the same numbers was appended.

## Pitfalls

- **Pooling bias favours the pooled configuration.** Any variant measured on one run's pool is
  scored harshly, because whatever it finds that the pool didn't is "wrong". Print the unjudged
  count next to every number. When the gap matters, grade the new cards rather than argue about them.
- **A dimension mismatch fails loudly, not quietly.** The pilot's 512-d column against the app's
  256-d query raises `different halfvec dimensions 512 and 256`. That is good: a silent fallback to
  text would have produced a plausible, wrong row.
- **An expression index is used only when the query uses the same expression.** Check with
  `EXPLAIN` that the 256 run says `Index Scan using eval_chunks_embedding_cut256_hnsw_idx`.
- **Renormalising doesn't change cosine rankings.** It is there to match migration 0004 and the
  index, not to change results. A test that "catches" a missing renormalisation is testing nothing.

## Try it

1. `pnpm eval --corpus snapshot --mode hybrid --dims 512`, then the same without `--dims`. Compare
   the `pooled` lines and the `unjudged in the top 5` lines.
2. Exercise: compute "right in the top 5" by hand for C01 at 256 from its printed ranks (`1,8,3`)
   and check it against the per-question share the page would use.
3. Exercise: the upper bound treats every unjudged card as right. Write the lower bound and the
   upper bound for hit@5 at 256, and say which questions decide the gap.
