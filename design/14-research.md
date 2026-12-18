# Design 14 research: a first screen that says why us

For PRD 001's amendment "the home page says why us" (2026-12-18). Four current landing pages of search
or AI tools, read on 2026-12-18 (text only, no screenshots taken). What each does on its first
screen, and what Design 14 takes from it.

| Site | First screen | Taken for Design 14 |
|---|---|---|
| [Kagi](https://kagi.com) | One ~11-word headline that names the edge without naming Google ("features no other engine has"). The proof under it is a sample query, not a screenshot. One trust line: "100% user funded. 0% advertising." The comparison with Google waits further down. | Name the edge, never the competitor (the PRD forbids competitor claims anyway). Keep the trust facts in one short line. Show a real query or result, not an illustration. |
| [Perplexity](https://www.perplexity.ai/hub) | Its edge is "backed by citations": answers "carry inline citations, so responses are checkable rather than opaque". The first screen shows an example prompt. | "Checkable" is the frame for our edge. A citation means more when the reader can open it, so the example reason is one tap from its sentence. |
| [Exa](https://exa.ai) | A five-word headline, a sub-line that says what is searched ("the largest index of public web…"), one primary button, one number as proof. No demo above the fold. | One sub-line says what is searched and where it comes from (Ashby, as the source). One number: the corpus line. Exa shows no demo; we show one, because our edge is something you can see. |
| [Linear](https://linear.app) | An eight-word headline, no sub-line, two buttons, then a crop of the real product UI as the hero image. | The real UI as the picture: the example reason is drawn with the match page's own parts (`.pair`, `.cn`, `.cited mark`), not a marketing illustration. |

What none of them does that we need: two ways in (search and CV match) on a 360 px first screen. The
directions differ in how they handle that: the search first with the CV match as a card under it (A),
two doors side by side (B), or the CV match first (C).

Competitor context (not on the page): `docs/research/2026-12-18-how-competitors-match-cvs.md`.
career-ops also pairs a quoted JD line with a CV line but never checks the quote, so "checked" carries
the claim. Our check: every citation the model returns is mapped back to a stored sentence of the ad,
and one that cannot be mapped is dropped (`src/lib/llm/match/parse-answer.ts`, `droppedCitations`;
`sentences.ts` only ever returns substrings of the ad).
