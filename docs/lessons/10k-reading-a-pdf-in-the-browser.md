> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 10k. Reading a PDF in the browser: the file never leaves

> Untagged; the code is on `main` after PR 10k (issue #91, PRD 002's amendment).

## The concept

Copying the text out of a PDF is awkward on a laptop and close to impossible on a phone, so a CV
matcher that only takes pasted text loses people at the first step. The usual fix is an upload: the
file goes to a server, the server takes the text out. That changes the privacy promise ("nothing of
the CV is stored") into one the visitor has to trust, and it adds a route, a size limit and a parser
on the server.

The fix here keeps the server exactly as it was. **The browser is the parser.** PDF.js, the PDF
reader inside Firefox, runs in the page: the visitor picks a file, the page checks it, PDF.js takes
the text out in a Web Worker, and the text lands in the same box a paste would fill. The visitor
reads it, fixes it if needed, and presses Match. The server receives text, as before. Two rules
carry it: **what the box shows is what the server gets** (so the extraction is simple and visible,
never "cleaned" behind the visitor's back), and **a 1.7 MB library is paid for only by those who
use it** (it loads on the first pick, never with the page).

## What was built

- [`src/lib/ui/cv-pdf.ts`](../../src/lib/ui/cv-pdf.ts): the checks before reading (type or `.pdf`
  name, then the first five bytes are `%PDF-`, then at most 10 MiB), the text's assembly (items
  joined by a space, a newline where PDF.js marks a line end, a blank line between pages, then
  `trim()`), and `readPdf`, which imports PDF.js on demand and turns every ending into a value:
  text, no text, locked, unreadable, reader failed, cancelled.
- [`src/components/match/cv-file.tsx`](../../src/components/match/cv-file.tsx): the picker's button,
  the reading panel in the box's place, the "Text from {file}" line, the file's errors and the inline
  "Replace the text in the box?" question, all owned by a `useCvPdf` hook beside the CV's state.
- [`src/test/pdf-fixtures.ts`](../../src/test/pdf-fixtures.ts): a 180-line PDF writer that builds
  every test file from the synthetic CVs in `fixtures/cv/`: one column, two columns, a scan, a
  password-protected file (RC4, written by hand), a broken one, a renamed `.docx`.
- [`scripts/cv-pdf-browser.ts`](../../scripts/cv-pdf-browser.ts): the same files picked in Chromium
  on `next build && next start`, with the real PDF.js and its worker.
- PR: 10k

## What was measured

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen: dynamic `import()` on first pick | JS on `/match` before any pick | 662,768 B (201,775 gzip), 9 files | Measured | Playwright, sum of script bodies on load |
| Before this PR | same | 654,292 B (198,697 gzip) | Measured | same, on `main` |
| Chosen | JS fetched on the first pick | 1,778,067 B (550,980 gzip), 7 files: PDF.js 503 KB, its worker 1.24 MB | Measured | same, after `setInputFiles` |
| Lost: PDF.js in the page's bundle | JS on `/match` before any pick | about +1.78 MB for every visitor | Estimated from the row above | — |
| Chosen | one-column CV, pick to filled, first pick | 253 ms | Measured (one run, local) | `scripts/cv-pdf-browser.ts` |
| Lost: the modern build of PDF.js | reads in Chromium 131 | 0 of 1: `a.toHex is not a function` | Measured | the same script, before the switch |

The page grew by 8.5 KB (3 KB gzip): the button, the states and their words. PDF.js itself adds
nothing until someone picks a file. The modern build of PDF.js lost because it calls
`Uint8Array.prototype.toHex`, a 2025 addition that Chromium 131 lacks; the legacy build ships the
polyfills, and CVs are often picked on older phones.

## Pitfalls

- **The modern build failed silently.** The page said "This PDF could not be read" for every file.
  PDF.js's error class was minified to `F`; only logging `name` and `message` showed the missing
  method. Test the reader in the oldest browser you mean to support, not the newest.
- **A check that passes for the wrong reason.** The first "no PDF.js before the pick" check matched
  `/pdf/` in script URLs; the bundler's chunk names are hashes, so it could never fail. It now looks
  for a class name only PDF.js's code contains.
- **Joining with spaces doubles spaces.** PDF.js emits `" "` items for gaps and `""` items to carry a
  line end. Joined literally with a space, a two-column CV came out as `Perfil   acessibilidade`.
  Blank items are now skipped in the join, and their line ends still count.
- **A scan is rarely empty.** A scanned CV often has a page number as its only text. "No text" means
  no letter at all, not an empty string, or the box fills with `1\n\n2`.
- **Order before size.** A 15 MB `.docx` renamed to `.pdf` must say "not a PDF", not "too large":
  the first bytes are checked before the size.

## Try it

Make a two-column PDF where each column is drawn whole, then compare.

```sh
pnpm vitest run src/lib/ui/cv-pdf.test.ts -t "two columns"
```

In `src/test/pdf-fixtures.ts`, change the two-column fixture to push all of the left column's runs
before the right column's, and run the test again. The text comes out in reading order, and the
test's "same line" assertion fails. The order in the box follows the order the PDF draws its text,
not where the text sits on the page: that is why the source line asks the visitor to check it.
