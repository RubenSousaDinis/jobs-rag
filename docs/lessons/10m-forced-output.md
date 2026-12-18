> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 10m. A format that demands N items makes the model invent them

> A companion to lesson 11 (grounded answers). Untagged; the code is on `main` after PR 10m.

## The concept

An output format is a contract, and a language model keeps contracts very well. It keeps them even
when the honest answer doesn't fit. If the format says "Gaps: 1 or 2 lines", the model writes at
least one gap for every job, also for a job whose every requirement the CV covers. Then it has two
choices: invent a weak gap ("the CV doesn't explicitly show quick prototyping"), or write a line
under the gaps heading that says the requirement is met. Both happened in this app. The second was
found in acceptance (issue #124): under "What the job asks for that your CV does not show", a line
named a remote-only-in-two-countries location rule, then said the CV's city meant it appeared to be met.

The fix is in the format, not after it: allow zero, say how zero is written, and say what a gap is
not. A count in a prompt should be a ceiling, not a quota, unless the data always has that many.

## What was built

- [`src/lib/llm/match/answer-request.ts`](../../src/lib/llm/match/answer-request.ts):
  the gaps rule went from "1 or 2 lines" to "0 to 2 lines", plus two sentences: "A requirement the
  CV shows is never a gap: it belongs in Reasons, or nowhere." and "If the CV shows everything you
  would list, leave out the "Gaps:" line and write no gap lines; never write a placeholder such as
  "none"."
- [`src/lib/llm/match/parse-answer.test.ts`](../../src/lib/llm/match/parse-answer.test.ts):
  a section with no Gaps heading, and one with an empty heading, both parse to `gaps: []`, and the
  heading doesn't leak into the "other lines" list. The parser already did this; the tests pin it.
- [`fixtures/llm/cv-match.json`](../../fixtures/llm/cv-match.json) and
  [`src/lib/match/example/fallback.json`](../../src/lib/match/example/fallback.json):
  re-recorded, because the replay is keyed on the exact bytes of the request, and a new prompt is a
  new request.
- PR: 10m, issue #124.

## What was measured

One live match per synthetic CV on the synthetic fixture corpus (199 invented jobs), words-only
search, Opus 5.5 for the answer, before and after the prompt change. Command:
`tsx --env-file=<keys file> scripts/match-measure.ts run <cv>`. All measured.

| Prompt | CV | Fitting jobs | Fitting jobs with 0 gaps | Gap lines | Gap lines saying "met" |
|---|---|---|---|---|---|
| Before ("1 or 2") | gameplay-programmer | 3 | 0 | 6 | 0 |
| Before | backend-payments | 4 | 0 | 7 | 0 |
| Before | designer-pt | 1 | 0 | 2 | 0 |
| **Before, total** | | **8** | **0** | **15** | **0** |
| After ("0 to 2") | gameplay-programmer | 2 | 0 | 2 | 0 |
| After | backend-payments | 5 | 1 | 7 | 0 |
| After | designer-pt | 1 | 0 | 2 | 0 |
| **After, total** | | **8** | **1** | **11** | **0** |

What this does and doesn't show:

- The original bug did **not** reproduce on the fixture corpus: 0 met-gaps before as well. It came
  from a real job ad, and it was 1 gap in 30. Three CVs can't measure a 1-in-30 rate, before or
  after. The evidence is "0 met-gaps after, format intact", not a rate.
- What moved is the shape the bug needs: before, all 8 fitting jobs had a gap (the format allowed
  nothing else). After, one strong fit (Backend Engineer, Bank Feeds) has none, and the gameplay
  CV's two fits have one gap each instead of two. Gaps per fitting job: 1.9 before, 1.4 after.
- Before, one gap was padding: "The CV doesn't explicitly show quick prototyping". That is the
  invented-gap failure in a milder form.
- Format, after: 24 sections parsed of 24, every reason labelled "CV: … Job: …" (28 of 28), 0
  dropped citations. The profile call ran again for each match, so the job lists differ between
  runs; this compares formats, not the same eight jobs.
- One thing to watch, not caused by this change as far as one sample can say: the gameplay CV's
  "no fit" lines were uncited in 6 of 6 after, 2 of 5 before. "No fit" lines weren't touched.

Cost: 6 matches and one forced 401, $0.4665 in the ledger (answers: 64,221 input and 10,382 output
tokens; profiles: 10,626 and 1,736).

**Rejected:** a filter after the model that drops gap lines containing words like "met". It only
works in the languages and phrasings you thought of (the designer CV gets answers in Portuguese),
and it hides the cause: the model would still be asked to write a gap that doesn't exist.

## Pitfalls

- **Zero needs a written form.** "0 to 2 lines" alone leaves the model to choose between an empty
  heading, no heading, or "- None". The last one parses as a gap that says "None". The prompt names
  one form (no heading) and forbids the placeholder; the parser accepts the other harmless one
  (empty heading) too.
- **A recording keyed on bytes breaks on purpose.** Changing one word of the system prompt makes
  every replay miss. That's the point: a test never passes on an answer to a different prompt. It
  also means the stale recordings must be deleted, not left to rot in the file.
- **Pinned numbers move with the recording.** The example page's test pinned "6 of 8 jobs fit". The
  new recording fits 5. That test was updated, and the reason written next to it.

## Try it

Put the old rule back in `ANSWER_SYSTEM_PROMPT` ("- 1 or 2 lines, each a requirement of the ad
that the CV does not show. Cite the ad.") and run the replay test:

```sh
pnpm exec vitest run src/lib/llm/match/client-from-env.test.ts -t replay
```

It fails with a replay miss: the request changed, so there's no recorded answer for it. Now read
the recorded answer in `fixtures/llm/cv-match.json` for "Bank Feeds" and ask: with the old rule,
what would the model have had to write under Gaps? Find one prompt of your own that asks for a
fixed number of anything ("three tips", "two risks") and check what comes back for an input that
has fewer.
