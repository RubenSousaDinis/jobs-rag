> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 7c. Show the proof, not a promise: a real cited reason on the home page

> Code at tag [`lesson-7c`](../../../../tree/lesson-7c). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A landing page usually claims what the product does. This one shows it: under the search box sits one
reason from a real CV match, with the job ad's own sentence beside it and a button that opens the ad's
passage with that sentence marked. The claim "every reason quotes the ad" can then be checked in one
tap.

Two rules make that honest. First, the page never writes the reason: it reads one the daily example
run already made (or the committed fallback). Second, the quoted Job line is not the model's text. The
model may paraphrase when it writes "Job: …". The page cuts the sentence out of the ad's passage with
the citation's own character offsets, so what sits in the quotes is the ad's wording, character for
character.

## What was built

- [`src/lib/match/example/home-reason.ts`](../../../../blob/lesson-7c/src/lib/match/example/home-reason.ts):
  the pick rule (the first strong fit's first CV / Job reason with a citation of its own ad that
  `/match` would mark), the fallback when today's example has none, the passage cut, and an in-memory
  cache (today's reason for an hour, a fallback for five minutes, so a cold read can't pin "invented").
- [`src/components/home-proof.tsx`](../../../../blob/lesson-7c/src/components/home-proof.tsx): the
  example as a labelled `figure`, with the source button that opens the passage.
- [`src/components/match/marked.tsx`](../../../../blob/lesson-7c/src/components/match/marked.tsx):
  `/match`'s marking code, moved out so both pages share it.
- [`src/app/page.tsx`](../../../../blob/lesson-7c/src/app/page.tsx),
  [`src/lib/ui/home-words.ts`](../../../../blob/lesson-7c/src/lib/ui/home-words.ts) and the home block
  of `globals.css`: design 14, direction A.
- PR: see the `7c-home-why` branch's PR (issue #139).

## What was measured

Measured with Playwright against `next dev` on the committed fallback example (no keys).

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen: passage cut at blank lines, ≤ 320 chars | "Match my CV" bottom at 1280 × 800 | 722 px (fold 800) | measured | Playwright, `getBoundingClientRect` |
| Lost: whole passage (778 chars) open | "Match my CV" bottom at 1280 × 800 | 1,092 px, below the fold | measured | same |
| Chosen layout, closed passage | "Match my CV" bottom at 360 × 740 | 752 px, 12 px **below** the fold | measured | same |
| The mock, with a shorter hand-picked reason | "Match my CV" bottom at 360 × 740 | 681 px | measured by design (`design/14-home-why/measurements.txt`) | `screenshot.cjs` |

The whole-passage variant lost because the passage opens by default from 1180 px, so its length
pushes the CV-match button out of the first screen. At 360 px nothing was cut: the rule picks the
fallback's *first* cited reason, which runs 3 + 4 lines where the mock's ran 2 + 2. That gap is open,
not solved: fixing it means a shorter h1 (CMO copy) or a different pick rule (design), not smaller type.

## Pitfalls

- **A mock's numbers are only as true as its data.** The fold was measured with a reason chosen for its
  length. The real pick rule takes the first qualifying reason, whatever its length. Measure the built
  page with the data it will really show.
- **A grid row spanned by a tall item grows every row it spans.** The card spans both rows at 1180 px;
  with plain `auto` rows its height was shared out, and a gap opened under the search box.
  `grid-template-rows: auto 1fr` gives the extra height to the second row only.
- **An in-memory cache outlives hot reload.** After a code change the dev server kept serving the old
  reason for the hour. Restart the server when the cached shape changes.
- **"Open on wide screens" without a layout shift.** `useSyncExternalStore` with a server snapshot of
  "closed" and a client snapshot from `matchMedia` opens the passage during hydration, before paint,
  with no `setState` in an effect.

## Try it

Make the card prove a different sentence.

```sh
pnpm vitest run src/lib/match/example/home-reason.test.ts
```

Then, in the test's `withJobs`, drop the first strong fit's first reason and run again. Does the pick
move to the next reason, or to another job? Check the new Job line is still inside the passage, and
that its quotes hold the ad's words, not `pair.job.text`.
