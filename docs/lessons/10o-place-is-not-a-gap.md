> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 10o. Tell the model where a fact goes, not only where it doesn't

> A companion to lesson 10m (a format that demands N items). Untagged; the code is on `main` after PR 10o.

## The concept

Lesson 10m told the model "a requirement the CV shows is never a gap". It still happened: for a CV
that says Montréal, the list "What the job asks for that your CV does not show" named "Remote – US and
Canada only" (issue #8).

A prohibition leaves the model holding a fact with nowhere to put it. Where a job is matters to the
reader, the ad states it as a requirement, and the format had two lists: reasons and gaps. So it went
into one of them. The fix gives each case its own place:

| The CV and the job's place | What the answer does |
|---|---|
| The CV meets it, or doesn't say | Nothing is listed as missing |
| The ad excludes people who live where the CV says | "Verdict: no fit", with that reason, cited |
| The job is elsewhere, nobody excluded | One line of its own: "Location: Berlin … the CV says London" |

A second guard sits in code, because a prompt is a request and a parser is a rule.

## What was built

- [`src/lib/llm/match/answer-request.ts`](../../src/lib/llm/match/answer-request.ts): rule 6, the table
  above.
- [`src/lib/llm/match/parse-answer.ts`](../../src/lib/llm/match/parse-answer.ts): a gap line that cites
  only the facts block (this site's own summary: title, company, place, pay) moves to the section's
  other lines. So does a "Location:" line written under "Gaps:". Moved, never dropped, and counted.
- [`scripts/match/place-ads.ts`](../../scripts/match/place-ads.ts): 24 invented ads in three sets.
  They skip retrieval and leave the fixture corpus alone, so the eval's saved numbers don't move.
- PR: 10o, issue #8.

## What was measured

Real Opus 5.5 answers for the Montréal CV: five runs of eight jobs before the change, the same five
sets after it. The answers are saved, so this recounts them for $0:

```sh
pnpm exec tsx scripts/match-measure.ts place-report
```

| | Before | After |
|---|---|---|
| Gap lines | 19 | 22 |
| Gap lines about place | 4 | 0 |
| … of them wrong | 4 | 0 |
| Jobs asking for a work permit the CV doesn't mention, listed as a gap | 4 of 4 | 0 of 4 |
| Jobs that exclude Montréal, called "no fit" | 5 of 5 | 5 of 5 |

**The reported line did not reproduce.** In 27 chances before the change (jobs whose place the CV
meets, in different wordings), the model never listed the place as a gap. What did reproduce, every
time, is its sibling: "You already have the right to work in Canada" as a gap for a CV that says
nothing about permits. So the prompt is shown to fix the sibling. For the reported line there is only
the parser's rule, which works if the line cited only the facts block; nobody saved what the live line cited.

**What lost: the first version of the parser's rule.** The idea was that a gap citing only the facts
block is never something the ad asks for, so it can be dropped. Two real answers said otherwise:

- The example match on this site had the gap "The location is Berlin. The job is hybrid. (the CV says
  London)". It cites only the facts, and it's true. Dropping it hides a real mismatch.
- One new answer had "The CV shows programming roles, not a systems design role", citing only the
  facts, because the job's title is there too. That is a real gap.

So the rule moves lines instead of dropping them, and a line that names the title and not the place
stays a gap.

## Pitfalls

- **The model can only judge what it was sent.** In the fixture corpus, 22 ads say where you must live
  or work. All 22 say it in one passage out of 6 to 11, and the match sends at most three, chosen by
  how well they match the CV's skills. "You live in the United States" matches no skill, so it can be
  left out, and then no prompt can help. (`match-measure.ts residence` counts this.) Fixing it is a
  retrieval change: always send that passage, or extract the residence rule at ingest and add it to
  the facts.
- **Perfect fits hide the bug.** The first set of ads matched the CV so well that the model wrote
  almost no gaps, so there was nowhere for the mistake to appear. The next two were written for
  partial fits and thin ads. All three stayed in the measurement.
- **A block is the smallest thing a citation can name.** Title and place share one block, so the
  citation can't tell them apart, and the parser has to read the words. One block per fact would be
  cleaner, and would change every request.

## Try it

In `isNotAGap` (`parse-answer.ts`), replace the last `return` with `return true;` and run:

```sh
pnpm exec vitest run scripts/match/place-count.test.ts
```

Two tests fail, both on a saved real answer. Read the line they are about: which heading would you
want to see it under? Then find a prohibition in a prompt of your own ("never mention X") and ask
where X should go instead.
