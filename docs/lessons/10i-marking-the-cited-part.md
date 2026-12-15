> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 10i. Marking the cited part, and a reason as two sides

> A companion to lesson 10h (citing a sentence). Untagged; the code is on `main` after PR 10i.

## The concept

Lesson 10h changed what the server sends: a cited ad block now carries the whole passage plus
character offsets of the sentence the model cited, and a reason written `CV: … Job: …` carries its
two sides apart. This lesson is the other half: how a page shows that without lying.

Three rules carry it. First, **show the passage, mark the part**: the reader needs the context to
judge the sentence, so the page never shows the sentence alone when it can place it. Second, **a
mark is not announced by every screen reader**, so the caption says it in words: "The model cited
the marked part." Third, **never guess**: when the server could not place a sentence, the page
shows the sentence alone, unmarked, instead of searching the passage for something that looks
like it.

## What was built

- [`src/lib/ui/match-view.ts`](../../src/lib/ui/match-view.ts): `Source` gains `marks` and
  `unlocated`; `validMarks` checks the offsets instead of trusting them (sorted, inside the text,
  non-empty, not the whole text); `joinSources` merges two citations of one passage in one line
  into one row; `captionOf` adds the sentence about the mark only when something is marked.
  `LineView` gains `pair`, the CV and Job sides with their citation numbers.
- [`src/components/match/match-result.tsx`](../../src/components/match/match-result.tsx):
  `Marked` cuts the passage at the offsets into text nodes and `<mark>` elements (no HTML is ever
  set); a reason with a pair is a `dl.pair` with **CV** and **Job** rows, any other line stays a
  paragraph in the same list.
- [`src/lib/ui/server/match-test-states.ts`](../../src/lib/ui/server/match-test-states.ts): the
  `pairs` state, which has every form at once: marked sentences, a whole passage, an unplaced
  sentence, pairs and one paragraph among them.
- PR: 10i

## What was measured

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen: offsets from the server, checked by the page | marks shown in the `pairs` state, first citation | 2 of 2 | measured | `pnpm vitest run src/components/match` |
| Chosen | horizontal scroll at 360 px, light and dark | none | measured | Playwright against `pnpm start`, `?state=match-pairs` |
| Chosen | mark colours, light / dark | ink `#111318` on `#EEF2FF`, 2 px `#1F45D8` underline / `#ECEDF0` on `#181D30`, `#9DB4FF` underline | measured (computed style) | same |
| Lost: find `block.text` in the passage with `indexOf` | — | not built | — | — |

The string search was the design's fallback before the server sent offsets. It lost because it can
place a sentence at the wrong copy of a repeated phrase, and because "not found" then becomes a
question the page answers by guessing. With offsets, the page only checks.

## Pitfalls

- **The whole passage is not "a mark over all of it".** If every sentence is cited, a mark from 0
  to the end says nothing the passage doesn't. `validMarks` drops that mark, so the caption doesn't
  promise a marked part either.
- **Two citations, one row.** A line can cite sentence 1 in one span and the whole passage in
  another. The row is one; the whole wins, because it covers the sentence. Two unplaced sentences
  of one passage are shown one per line, since neither can be put back into the passage.
- **Offsets are UTF-16 indexes.** JavaScript's `slice` counts the same way, so the server's offsets
  work as they are. A Python or Rust client would need to convert them.
- **A dropped mark shows less; a moved mark lies.** The page never repairs an offset: a mark it
  can't trust is dropped.

## Try it

Run the built page with the test states and open the first citation:

```sh
pnpm build && SEARCH_UI_TEST_STATES=1 pnpm start
# then open http://localhost:3000/match?state=match-pairs, paste any text, Match my CV
```

Now break the contract on purpose: in `match-test-states.ts`, give one `sentenceBlock` a sentence
the passage doesn't contain and see the test state refuse to build. Then change a mark's `end` to
past the passage's length in a unit test and check that `validMarks` drops it, and that the caption
loses its second sentence with it.
