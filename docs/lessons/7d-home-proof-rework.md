> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 7d. A label is a claim too: the home card's verdict, fold and passage

> Code at tag [`lesson-7d`](../../../../tree/lesson-7d). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Lesson 7c put one real cited reason on the home page. Its acceptance failed on live data: the day's
example had no "strong" fit, so the strict pick rule found nothing and the page showed the invented
fallback. The rule was stricter than the promise. The card proves one thing, that the quoted sentence
is the ad's own and is checked, and that holds at any verdict. So the CPO widened the rule: the first
strong fit with a qualifying reason, else the first possible one.

Widening a rule moves the honesty problem somewhere else. The card had the words "Strong fit"
hard-coded, which was true only because the old rule allowed nothing else. Once a possible fit can be
picked, that label would lie. A label is a claim, and a claim needs a source: the label now comes from
the picked job's verdict, through the same `VERDICT_WORDS` map `/match` uses, and a test fails if it
ever stops following it.

## What was built

- [`src/lib/match/example/home-reason.ts`](../../../../blob/lesson-7d/src/lib/match/example/home-reason.ts):
  `pickReason` runs the old per-job search once per verdict in `PICK_ORDER = ["strong", "possible"]`
  and returns the verdict with the reason. `cutPassage` drops the ad's list and heading markers
  ("- ", "1. ", "## ") at line starts and moves the mark with the text.
- [`src/components/home-proof.tsx`](../../../../blob/lesson-7d/src/components/home-proof.tsx): the
  label and its class from `r.verdict`; the quote in its own `span.ex-quote` so it can be clamped
  while the citation number stays visible.
- `src/app/globals.css`, the home block: the CV and Job lines clamped to two lines each; the "your CV
  isn't stored" link given a 44 px hit area.

## What was measured

Playwright against `next dev`, 360 × 740 and 1280 × 800, light and dark (both themes gave the same
numbers). The "possible" state is a synthetic row in a throwaway database: the committed fallback with
one job set to "possible" and every other to "stretch". No model was called.

| Variant | Metric | Value | Measured / estimated |
|---|---|---|---|
| Lost: unclamped (PR 7c), fallback | "Match my CV" bottom at 360 × 740 | 752 px, 12 px below the fold | measured |
| Chosen: two lines each, fallback | same | 685 px | measured |
| Chosen: two lines each, only a possible fit | same | 685 px | measured |
| Chosen, paused (no client): the paused line | its bottom at 360 × 740 | 704 px | measured |
| Chosen, 1280 × 800, possible / fallback | "Match my CV" bottom | 743 / 677 px | measured |
| "your CV isn't stored" link | height | 16 px before, 44 px after | measured |

The clamp gave back 67 px at 360: the CV line went from 68 to 45 px, the Job line from 90 to 45 px.

## Pitfalls

- **A hard-coded label is a second copy of the rule.** "Strong fit" in the JSX was the pick rule
  restated as text. Changing the rule without the label would have shipped a false claim, and no test
  of the rule alone would have caught it. Test the label at the page, against a possible-only example.
- **Class names collide across pages in one global stylesheet.** The first try named the clamped span
  `.q`, which the eval page already uses for a grid with padding. The clamp "worked" (an ellipsis on
  line two) while a third line still showed. Grep a class name before using it.
- **A clamp hides what follows the text.** The citation number sat at the end of the Job line; clamping
  the whole line would cut it off. Clamp only the quote and place the number beside it.
- **Strip markers without breaking offsets.** The mark is a pair of character offsets into the passage.
  Removing "- " shifts every later offset, so the shift is computed per removed marker, not guessed.

## Try it

```sh
pnpm vitest run src/lib/match/example/home-reason.test.ts src/app/page.test.tsx
```

Add "stretch" to `PICK_ORDER` and run again. Which test fails, and is it the one you would want to
fail? Then decide: should a stretch ever be shown as proof, and what would its label have to say?
