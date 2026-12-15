> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 7b. Links that open a new tab

> Code at tag [`lesson-07b`](../../../../tree/lesson-07b). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A search result is work the reader has already done: a query, filters, a scroll position, a few
notes and copies opened. A link that replaces the page throws that away, and the Back button does not
always bring it back the way it was. So every link to a job ad (View ad and Apply) now opens a new
tab, and the results stay where they were.

A new tab is not free. It surprises people who expect a link to stay put, and a screen reader user
cannot see the tab appear. Three things make it safe:

1. `target="_blank"` opens the tab.
2. `rel="noopener noreferrer"` cuts the new page off from this one. Without `noopener` the ad's page
   could reach back through `window.opener` and send this tab somewhere else ("reverse tabnabbing").
   `noreferrer` also keeps the search address, which holds the query, out of the employer's logs.
3. The link says so. Its accessible name ends "(opens in a new tab)", so a screen reader announces it
   before the reader leaves. The small arrow icon already on these links shows it to sighted readers.

The rule is narrow on purpose: only job links change. The about page's provider terms and the
repository link still open in the same tab, because nothing there is lost by leaving.

## What was built

- [`src/components/result-card.tsx`](../../../../blob/lesson-07b/src/components/result-card.tsx):
  `OutLink`, the one component behind every View ad and Apply link on a search card and on each copy
  of the same ad in other locations, gains the new tab and the spoken suffix.
- [`src/components/match/match-result.tsx`](../../../../blob/lesson-07b/src/components/match/match-result.tsx):
  unchanged. The match result already opened ads in a new tab, with the same words, because a match
  costs an LLM call and cannot be reloaded for free. The search card now uses the same suffix, so the
  site speaks one way.
- [`design/12-eval-about/handoff.md`](../../../../blob/lesson-07b/design/12-eval-about/handoff.md):
  the "external links open in the same tab" rule now names job links as the exception.
- Tests in `search-screen.test.tsx`, `match-screen.test.tsx` and `about.test.tsx`.
- PR: 7b

## What was measured

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen: new tab, suffix in the `aria-label` | search card links with `target`, `rel` and the suffix | 6 of 6 (a card and two copies) | measured | `pnpm vitest run src/components/search-screen.test.tsx` |
| Mutation: `target="_blank"` removed from `OutLink` | the new test | fails (1 of 41) | measured | same, after the edit |
| Whole suite | tests | 2,850 passed, 0 failed, 0 skipped (also with `LLM_MODE=replay`) | measured | `pnpm test` |

What lost: a visually hidden `<span>` with "opens in a new tab" inside the link. It works as well,
but the links already carry an `aria-label` (the label alone, "View ad", says nothing about which
job), and an `aria-label` replaces the link's content for assistive technology, so the hidden span
would never be read. One place for the name is simpler than two.

## Pitfalls

- `noopener` alone is the modern browser default for `target="_blank"`, but writing it costs nothing
  and protects older browsers. `noreferrer` is not a default and matters here: the search address
  carries the reader's query.
- An `aria-label` overrides the visible text. If the visible text changes and the label does not, a
  voice-control user who says "click View ad" may not hit the link. Keep the label starting with the
  visible words, as here.
- A blanket rule ("all external links in a new tab") would have changed the about page too. The tests
  pin both sides: job links open a new tab, the about page's links do not.

## Try it

```sh
pnpm vitest run src/components/search-screen.test.tsx -t "new tab"
```

Then delete `noreferrer` from `OutLink` in `result-card.tsx` and run it again. The test fails on the
`rel` check. Put it back, open a search in the dev server (`pnpm dev`), and inspect a View ad link in
the browser's accessibility panel: its name ends "(opens in a new tab)".
