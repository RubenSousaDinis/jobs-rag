> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 06e. Grade what the pool missed, and don't say who found it

> Code at tag [`lesson-06e`](../../../../tree/lesson-06e). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Nobody can grade every job for every question. So you **pool**: take the top results of the searches
you want to measure, and grade only those. Anything outside the pool counts as wrong.

That is fair only to the searches that fed the pool. Our 71 grades came from one search, at 512
dimensions. When we scored 256 on them, each new job it showed was wrong by default, even a perfect
one. This is **pooling bias**, and no formula removes it. You close the gap by grading the missing
jobs, from **both** sides.

The second risk is the person grading. If a card says "found by 256", what they hope for leaks into
the grade. So the grader works **blind**: the page doesn't say which side showed a card.

## What was built

- [`eval/pool.ts`](../../../../blob/lesson-06e/eval/pool.ts): the ungraded round. It runs today's
  hybrid search at both sizes, takes each top 5, merges copies of one ad, and drops every card that
  already has a grade.
- [`eval/label-page.ts`](../../../../blob/lesson-06e/eval/label-page.ts): the same labelling page, with
  its own place in the browser's storage. Grades left there by earlier rounds are neither read nor
  overwritten. In the export, the committed file wins for every card that isn't on the page.
- [`eval/labels.ts`](../../../../blob/lesson-06e/eval/labels.ts): `labelsChange` compares an export with
  the committed grades: kept, added, lost, changed.

![The page with invented ads, at 1280 and 360 px](images/06e-ungraded-page-synthetic.jpg)

Blind means more than hiding a label. The page's embedded data has no field for the run, the header
doesn't name the two sizes, and cards are ordered by a hash of question and job. A test swaps which
run found which card and expects the same page, byte for byte. The command prints totals per side
and totals per question, never the two crossed, since the grader may read the terminal too.

## What was measured

Hybrid, 15 questions, the frozen snapshot, $0. All measured.

| Search | Ungraded at 256 | Ungraded at 512 | In both | Cards to grade | Command |
|---|---|---|---|---|---|
| Today's | 22 of 71 | 10 of 71 | 5 | **27** | `pnpm eval:pool --ungraded` |
| Without PR 5q's rank-down of old ads | 22 of 71 | 6 of 71 | 4 | 24 | one-off script, `staleFactor: 1` |

We had planned for 28 cards. That was 22 + 6, which counts the shared cards twice: there were 24.
Then PR 5q started ranking ads older than 180 days a little lower, which took 512's top 5 from 6
ungraded cards to 10. The scores moved with it, on the same 71 grades:

| | Right in the top 5 | If every ungraded card were right |
|---|---|---|
| 256 | 50.7% | 80.0% |
| 512 | 64.0% | 77.3% |

The ranges still overlap, so which size wins is still **not settled**. Grading the 27 cards removes
that uncertainty.

## Pitfalls

- **A pool goes stale when the ranking changes.** Any ranking change can bring in new ungraded cards.
  Make the page just before grading, and don't change the ranking until the comparison has run.
- **Adding up two lists isn't merging them.** Count different cards, not rows.
- **The browser remembers.** The older pages share one storage key, and there the browser's copy beats
  the committed file. Here that could have changed an old grade without anyone noticing.
- **The page didn't fit a phone.** At 360 px it was 487 px wide, and a CV question's sticky header
  covered 528 of 740 px. Both are fixed for every round.

## Try it

Make the page and grade it (0, 1, 2; arrows to move; `e` to export):

```sh
pnpm eval:pool --ungraded
open fixtures/real/eval-labelling-ungraded.html
```

Then check the export, put it in place, and compare the two sizes. No keys, no cost:

```sh
pnpm eval:pool --check ~/Downloads/gold-real-labels.json   # must say 71 unchanged, 0 lost, 0 changed
cp ~/Downloads/gold-real-labels.json eval/gold-real-labels.json
pnpm eval --corpus snapshot --mode hybrid --dims 256
pnpm eval --corpus snapshot --mode hybrid --dims 512
```

Both runs must say `unjudged in the top 5: 0 of 71`. If one doesn't, the ranking changed after the
page was made: run the first command again, and it asks only for the new cards.

Exercise: with 15 questions, one question is worth 6.7 points of hit@5. How big a gap between 256 and
512 would you need before paying to embed everything again? Write it down before you see the result.
