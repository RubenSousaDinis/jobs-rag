> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 10h. Citing a sentence, not a passage

> A companion to lesson 11 (grounded answers). Untagged; the code is on `main` after PR 10h.

## The concept

Anthropic's search results cite whole text blocks. The docs say "the text block is the minimal
citable unit", so the size of your blocks sets the size of your citations. In lesson 11, one block
was one passage of the ad, so every citation opened a whole passage: a median of 673 to 927
characters (measured, PR 10b). The reader then had to hunt for the line that backs the reason.

The fix doesn't change the prompt. It cuts each passage into sentences and sends **one block per
sentence**. A citation then points at a sentence. The page still wants the whole passage, with the
cited sentence marked inside it. So the server maps a cited block back to its passage and sends
character offsets.

The second change is in the format. Each reason is written `CV: <fact> Job: <requirement>`. The
parser splits it into two sides, so a reader can scan "you have / they want".

## What was built

- [`src/lib/llm/match/sentences.ts`](../../src/lib/llm/match/sentences.ts): `splitSentences`. It
  returns ranges, not strings, so `text.slice(start, end)` is always the sentence exactly. Line
  breaks always end a sentence. List markers are left out. Known abbreviations, initials, and a
  following lowercase word don't end one.
- [`src/lib/llm/match/answer-request.ts`](../../src/lib/llm/match/answer-request.ts): `sentBlocks`,
  the one list of blocks. The request sends it, and the parser reads citations against it. It
  rebuilds the list from the same job, the same way, so there's no shared state to keep in sync.
- [`src/lib/llm/match/parse-answer.ts`](../../src/lib/llm/match/parse-answer.ts): `citedPart` gives
  each cited passage one of three states. `sentences` comes with a mark. `whole` means every
  sentence was cited, so there's no mark. `unlocated` means the sentence isn't at its offsets, so it
  is sent alone and never guessed. `splitPair` handles the CV/Job split.
- [`src/lib/llm/match/wire.ts`](../../src/lib/llm/match/wire.ts): the contract the page builds on.
- PR: 10h (issue #71, PRD 005).

## What was measured

All five synthetic CVs ran once with both changes, on real Opus 5.5 and Haiku 5.5 calls
(`tsx scripts/match-measure.ts run <cv>`, words-only search over the fixture corpus, 2026-12-15).

| CV | Answer tokens in / out | Match cost | 10b's cost | Citations | Median cited text | Reasons labelled |
|---|---|---|---|---|---|---|
| Backend, payments | 11,272 / 2,535 | $0.0961 | $0.086 | 29 | 110 chars | 19 of 19 |
| Gameplay programmer | 10,991 / 1,697 | $0.0782 | $0.065 | 15 | 119 | 9 of 9 |
| Physical therapist | 11,507 / 1,658 | $0.0795 | $0.067 | 9 | 116 | 7 of 7 |
| Product designer (PT) | 9,941 / 1,371 | $0.0675 | $0.066 | 10 | 109 | 6 of 6 |
| Cellist (fits nothing) | 7,501 / 840 | $0.0471 | $0.047 | 8 | 151 | no reasons |

- **Measured:** 40 of 40 sections parsed. No citation was dropped (10b dropped none either), and
  no reason line was left uncited.
- **Measured:** none of the cited passages was `unlocated`. On the four runs that count marks, 41
  were marked sentences and none was `whole`. The first run predates the counter; the replay test
  checks that its 29 citations are all located.
- **Measured:** the median cited text fell from 673–927 characters to 109–151. The input grew by
  about 1,300 to 2,400 tokens per answer, because each block carries overhead.
- **Measured:** cost per answered match was $0.047 to $0.096, with a mean of $0.074. The bar is
  $0.11. The whole run cost $0.3684.
- Compared with 10b's runs of A and B apart, the combined run lost nothing. A alone gave a median
  of 112–131 characters; B alone labelled 30 of 30 lines. Nothing lost, so A alone was not shipped.

## Pitfalls

- **Find a sentence by its position, not by its text.** The obvious mapping searches the passage
  for the cited words. It is wrong when a sentence appears twice, and a near-match is a guess. The
  offsets come from the split itself. The only check left is "is the sentence still at its offsets".
  If not, the page shows the sentence alone.
- **Deduplicating citations by text broke.** The old parser treated two citations as the same when
  their passages had the same text. With sentences, two citations of one passage can mark different
  sentences, so the comparison now includes the marks.
- **"1." is not a sentence.** A numbered list item looks like a sentence ending. The list marker is
  removed before splitting.
- **The labels are matched case-sensitively.** `Job:` splits the line, but `job:` inside a CV fact
  doesn't. A line that is labelled on one side only stays a paragraph.

## Try it

Add an abbreviation the splitter doesn't know to a passage, such as `"Use a typed language, viz. Go.
Then ship."`. Then run:

```sh
pnpm exec vitest run src/lib/llm/match/sentences.test.ts
```

Write a test that shows where the cut falls. Then decide whether `viz` belongs in `ABBREVIATIONS`.
A wrong cut makes a mark a little shorter or longer, but it never makes a mark wrong. Why?
