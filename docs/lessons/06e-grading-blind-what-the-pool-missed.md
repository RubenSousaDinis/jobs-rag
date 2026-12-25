> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 06e. Grade what the pool missed, and don't say who found it

> Code at tag [`lesson-06e`](../../../../tree/lesson-06e). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Nobody can grade every job for every question. So you **pool**: take the top results of the searches
you want to measure, and grade only those. Anything outside the pool counts as wrong.

That is fair only to the searches that fed the pool. Our 71 grades came from the top 5 of one search,
at one vector size. Score the other size on them, and each new job it shows is wrong by default, even
a perfect one. This is **pooling bias**, and no formula removes it. You close the gap by grading the
missing jobs, from **both** sides.

The second risk is the person grading. If a card says "found by 256", what they hope for leaks into
the grade. So the grader works **blind**: the page doesn't say which side showed a card.

## What was built

- [`eval/pool.ts`](../../../../blob/lesson-06e/eval/pool.ts): the ungraded round. It runs today's
  hybrid search at both sizes, takes each top 5, merges copies of one ad, and drops every card that
  already has a grade.
- [`eval/label-page.ts`](../../../../blob/lesson-06e/eval/label-page.ts): the same labelling page, with
  its own place in the browser's storage. Grades left there by earlier rounds are neither read nor
  overwritten. In the export, the committed file wins for every card that isn't on the page.
- [`scripts/eval-pool.ts`](../../../../blob/lesson-06e/scripts/eval-pool.ts): `--check` refuses an
  export that loses or changes an old grade, or that leaves a card of the round without one.

![The page with invented ads, at 1280 and 360 px](images/06e-ungraded-page-synthetic.jpg)

Blind means more than hiding a label. The page's embedded data has no field for the run, the header
doesn't name the two sizes, and cards are ordered by a hash of question and job. A test swaps which
run found which card and expects the same page, byte for byte.

It also covers everything around the page. The first version of this lesson, the pull request and the
command's output all said more than the total. The person grading can read those too. So this lesson
gives the total only, and `pnpm eval:pool --split` refuses to say more until every card is graded.

## What was measured

| What | Value | Measured / estimated | Command |
|---|---|---|---|
| Grades before this round | 71 | measured | `grep -c '"q"' eval/gold-real-labels.json` at this tag |
| Cards nobody had graded, both sizes together | **27** | measured | `pnpm eval:pool --ungraded` |
| Time to grade them | 7–9 min, at 15–20 s a card | estimated | the same command prints it |
| Page width on a 360 px screen, before and after | 487 → 360 px | measured | one-off browser script |

The 27 and the time are not reproducible from the repo, because they need our frozen snapshot, and it
holds real ads that we don't publish. The page width isn't either, because the script isn't in the
repo.

We had planned for 28 cards. That number added two lists together, so a card on both was counted
twice. The ranking has also changed since then (PR 5q ranks old ads a little lower), and a new ranking
shows other cards.

Which size wins is still **not settled**. Grading the 27 cards removes one doubt: no card will count
as wrong only because nobody looked at it. It doesn't remove the other: 15 questions are a small
sample, and one question is worth 6.7 points of hit@5 (1 ÷ 15).

## Pitfalls

- **A pool goes stale when the ranking changes.** Any ranking change can bring in new ungraded cards.
  Make the page just before grading, and don't change the ranking until the comparison has run.
- **Adding up two lists isn't merging them.** Count different cards, not rows.
- **A half-finished export looks fine.** Our first check only looked at the old grades, so it passed a
  file with most of the new cards still ungraded. A check needs the list of what should be there.
- **The browser remembers.** The older pages share one storage key, and there the browser's copy beats
  the committed file. Here that could have changed an old grade without anyone noticing.
- **The page didn't fit a phone.** It was wider than the screen, and a long question's sticky header
  covered most of it. Both are fixed for every round.

## Try it

This works in a fresh clone, with no database and no keys. Break the blinding and see what notices:

1. In `eval/pool.ts`, make `shuffled` return `[...candidates]`, without the sort.
2. Run `pnpm vitest run eval/pool.test.ts`.
3. Two tests fail. Say what the order of the cards would now tell the person grading. Then undo it.

With a snapshot of your own (`pnpm eval:snapshot`) and a first round of grades, the whole sequence is
below. Grade before you run the two evals: they print a count per size.

```sh
pnpm eval:pool --ungraded
open fixtures/real/eval-labelling-ungraded.html            # 0, 1, 2 to grade; e to export
pnpm eval:pool --check ~/Downloads/gold-real-labels.json   # old grades unchanged, 0 missing
cp ~/Downloads/gold-real-labels.json eval/gold-real-labels.json
pnpm eval:pool --split
pnpm eval --corpus snapshot --mode hybrid --dims 256
pnpm eval --corpus snapshot --mode hybrid --dims 512
```

Both evals must say `unjudged in the top 5: 0`. If one doesn't, the ranking changed after the page was
made: run the first command again, and it asks only for the new cards.
