> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 10n. Ligatures in a PDF: a joining problem, not a character problem

> Untagged; the code is on `main` after PR 10n (bug #140, PRD 005's CV match).

## The concept

Good typesetting draws "fi", "fl", "ff", "ffi" and "ffl" as one glyph, a **ligature**, so the dot of
the i doesn't collide with the hook of the f. A PDF stores glyphs, not words. To turn a PDF back
into text, the reader maps each glyph to characters (the font's ToUnicode table) and then decides
where words begin and end from where the glyphs sit on the page.

Bug #140 looked like a character problem: "Pro fi le", "English ( fl uent)". The obvious fix is
Unicode normalisation (NFKC turns U+FB01 "ﬁ" into "f" + "i"). It is the wrong fix here. PDF.js
already applies that normalisation, and the spaces were still there. They came from **joining**:
a word processor often puts the ligature glyph in a second font (the first font's 8-bit encoding
has no room for it), PDF.js starts a new text item on every font change, and our joiner put a space
between every two items. The fix uses the geometry PDF.js gives with each item: if the next item
starts where the previous one ended, on the same baseline, it is the same word.

## What was built

- [`src/lib/ui/cv-pdf.ts`](../../src/lib/ui/cv-pdf.ts): `pageText` joins two items with nothing
  when they touch (the gap is under 5% of the font's height) and with one space otherwise. Items
  without geometry, or with PDF.js's blank " " item between them, keep the space.
- [`src/test/pdf-fixtures.ts`](../../src/test/pdf-fixtures.ts): the hand-written PDF writer can now
  draw U+FB00–FB04 the way a word processor does: switch to a second, subset-named font for the one
  glyph, then back, inside one text object. Its ToUnicode maps the glyph to the ligature code point
  or to plain letters.
- [`src/lib/ui/cv-pdf.test.ts`](../../src/lib/ui/cv-pdf.test.ts): the real PDF.js over
  `cv-ligatures.pdf`, plus unit cases for touching items, real gaps, two columns and a new line.
- PR: 10n

## What was measured

The ligature fixture read by the real PDF.js (Node build, `pnpm vitest run src/lib/ui/cv-pdf.test.ts`),
and in Chromium by `scripts/cv-pdf-browser.ts` against `next start`. All measured.

| Variant | "Profile" line | "fluent" line | "fintech" line |
|---|---|---|---|
| Before: a space between every two items | `Pro fi le` | `English ( fl uent)` | `Senior fi ntech engineer` |
| Lost: NFKC on the text (PDF.js already does it) | `Pro fi le` | `English ( fl uent)` | `Senior fi ntech engineer` |
| Chosen: join touching items | `Profile` | `English (fluent)` | `Senior fintech engineer` |

The NFKC row is not a separate run: PDF.js normalises by default (`disableNormalization` is false),
so the "before" row is already NFKC output. The raw items prove it: the glyph mapped to U+FB01
arrives as the item `"fi"`, two letters, at x = 65.56, right where `"Pro"` (x = 50, width 15.56)
ends.

A first fixture did not reproduce the bug at all: with both fonts named `Helvetica`, PDF.js kept
one item per line. It only starts a new item when the font's *name* changes, which is why the
fixture's second font is `BCDFEE+Helvetica`, a subset name like the ones word processors write.

## Pitfalls

- A fixture that passes before the fix proves nothing. Dump the raw `getTextContent()` items first
  and check that they split the way the bug report says.
- A word list ("fi" followed by "le" is a word) would fix this CV and break the next one. Geometry
  is what the PDF actually says.
- The threshold matters. Helvetica's space is 0.278 of the font size; PDF.js treats a gap as a space
  from about 0.1. Half of that, 0.05, keeps every real gap and absorbs rounding.
- `hasEOL` on the last item adds a trailing newline; `documentText` trims it. Unit tests on
  `pageText` see it.

## Try it

Change `TOUCH` in `src/lib/ui/cv-pdf.ts` to `0.5` and run:

```sh
pnpm vitest run src/lib/ui/cv-pdf.test.ts
```

The "real gap stays a space" test should fail: "Senior" and "fintech" are 2.78 points apart at
size 10, under half the font's height, so they get glued. Notice the real-PDF test still passes:
there PDF.js put a blank " " item in the gap, and a blank item always means a space. Then set
`TOUCH` to `0` (nothing ever touches) and see which tests fail instead.
