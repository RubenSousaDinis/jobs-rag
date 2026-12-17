> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 12d. A number needs its sample size

> Code at tag [`lesson-12d`](../../../../tree/lesson-12d). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

"MRR 0.62" says nothing about how sure you can be. On 300 questions it is a fair summary; on 15 it can
move a lot when one question goes the other way. A retrieval score is an average over questions, and
the number of questions sets how far one of them can push it. So the count belongs right beside the
number, where a reader sees both at once, not in a footnote. On /eval every headline number now reads
like "0.904 · on 30 questions".

## What was built

- [`eval/results.ts`](../../../../blob/lesson-12d/eval/results.ts): `questionCount(row)`, the number
  of questions a saved row's numbers rest on, counted from the row's own per-question ranks.
- [`src/components/eval-page.tsx`](../../../../blob/lesson-12d/src/components/eval-page.tsx): each
  headline number gets "on N questions" under it, in the page's blue mono.
- [`src/app/eval/eval.test.tsx`](../../../../blob/lesson-12d/src/app/eval/eval.test.tsx): the
  committed file shows "on 30 questions" three times; a row without per-question ranks shows none.

The count is read from the row, never from the gold file. The gold file can change after a run, and
an old row would then claim a count it was never measured on. A row saved before per-question ranks
existed shows no count at all: no count beats a wrong one.

## What was measured

| Questions | One question more or less moves hit@k by | Measured / computed | Source |
|---|---|---|---|
| 30 (today's fixture row) | 3.3 points | measured, shown on /eval | `pnpm build && pnpm start`, /eval section 1 |
| 15 (the slim gold set coming in PR 6b) | 6.7 points | computed: 100 ÷ 15 | — |

Halving the questions doubles how far one question moves the number. Nothing lost here; there was
one variant.

## Pitfalls

- Counting from the gold file is the easy mistake: it is right today and silently wrong the day the
  gold file grows.
- Recall rests on answers, not questions. "On 30 questions" is still true for it, and the margin
  already gives the answer count ("55 ÷ 57").

## Try it

Copy the newest row of `eval/results.json` into a scratch test, cut its `perQuery` to 5 entries, and
render `EvalPage` with it. The count drops to "on 5 questions" while the gold file still says 30.
Then delete `perQuery`: the count disappears.
