> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 10o. Tell the model where a fact goes, not only where it doesn't

> A companion to lesson 10m (a format that demands N items). Untagged; the code is on `main` after PR 10o.

## The concept

Lesson 10m told the model "a requirement the CV shows is never a gap". It still happened: for a CV
that says Montréal, the list "What the job asks for that your CV does not show" named "Remote – US and
Canada only" (issue #8).

Our guess at why: a prohibition leaves the model holding a fact with nowhere to put it. The ad states
its place as a requirement, and the format had two lists, reasons and gaps. We didn't test that guess.
We tested the fix it suggests, which gives each case its own place:

| The CV and the job's place | What the answer does |
|---|---|
| The CV meets it | Nothing is listed as missing |
| The ad excludes people who live where the CV says | "Verdict: no fit", with that reason, cited |
| The job is elsewhere, but nobody is excluded | A line of its own: "Location: … Berlin … the CV says London" |
| The ad asks for a work permit the CV doesn't mention | The same line: "… the CV doesn't mention a right to work" |

A second guard sits in code, because a prompt is a request and a parser is a rule.

## What was built

- [`answer-request.ts`](../../src/lib/llm/match/answer-request.ts): rule 6, the table above.
- [`parse-answer.ts`](../../src/lib/llm/match/parse-answer.ts): three kinds of line move to the
  section's other lines. The "Location:" line; a gap that is nothing but the job's location; and a gap
  that names the location and cites only this site's own summary of the job. Moved, never dropped.
- [`place-ads.ts`](../../scripts/match/place-ads.ts): 24 invented ads in three sets. They skip
  retrieval and leave the fixture corpus alone, so the eval's saved numbers don't move.
- PR: 10o, issue #8.

## What was measured

All measured: real Opus 5.5 answers for the Montréal CV, eight ads a run. The answers are saved, so
this recounts them for $0:

```sh
pnpm exec tsx scripts/match-measure.ts place-report
```

| | Before | First version (lost) | Shipped |
|---|---|---|---|
| Runs | 5 | 5 | 3 |
| Gap lines | 19 | 22 | 13 |
| A place the CV meets, listed as a gap | 0 of 26 | 0 of 27 | 0 of 17 |
| A permit the CV doesn't mention: listed as a gap | 4 of 4 | 0 of 4 | 0 of 2 |
| … said on the "Location:" line | 0 of 4 | 0 of 4 | 2 of 2 |
| A job that excludes Montréal is "no fit" | 5 of 5 | 5 of 5 | 3 of 3 |
| The hybrid Berlin job's verdict | no fit, twice | stretch, twice | stretch |
| "Senior Gameplay Programmer" verdict | no fit | stretch | stretch |

**The reported line did not reproduce.** In 26 chances the old prompt never listed a met place as a
gap, so nothing here shows the prompt fixed it. The parser's rule would move that line, but it moved
none in these 13 answers: it is a guard with no real case behind it.

**Two verdicts got softer.** The Berlin ad excludes nobody, so "stretch" follows from the new rule.

**What lost:**

- **The first version of the prompt.** It wrote nothing about a permit the CV doesn't mention. The
  gap was gone, and so was the information. The CV really doesn't show it, and the reader needs it.
- **Dropping every gap that cites only our summary**, the plan we started from. The site's example had
  "The location is Berlin. The job is hybrid. (the CV says London)", which is true and cites only the
  summary.
- **Moving every such gap**, the next try. One real answer had "The CV shows programming roles, not a
  systems design role", citing the summary because the job's title is there. That is a real gap. So
  now only a line that names the place moves.

## Pitfalls

- **The model can only judge what it was sent.** In the fixture corpus, 23 ads say where you must live
  or work. Each says it in one passage of 6 to 11 (median 7), and the match sends at most three. If
  that passage isn't one of them, no prompt can help. (`match-measure.ts residence` counts this.) The
  fix belongs in retrieval: always send that passage, or extract the rule when the ad is read in.
- **"Excludes" has soft edges.** For a London CV, an ad that says "you can live anywhere in the
  European Union" still got "strong", with the "Location:" line beside it.
- **Perfect fits hide the bug.** The first set of ads fitted so well that the model wrote almost no
  gaps. The next two sets are partial fits and thin ads. All three stayed in the measurement.
- **A block is the smallest thing a citation can name.** Title, place and pay share one block, so the
  parser has to read the words to tell them apart.

## Try it

In `isOnlyPlace` (`parse-answer.ts`), replace the last `return` with `return true;` and run:

```sh
pnpm exec vitest run scripts/match src/lib/llm/match/parse-answer.test.ts
```

One of the failures is about a saved real answer. Read its line: which heading would you want to see
it under? (`pnpm exec tsx scripts/match/break-its.ts` does this for every rule.) Then find a "never
mention X" in a prompt of your own, and ask where X should go instead.
