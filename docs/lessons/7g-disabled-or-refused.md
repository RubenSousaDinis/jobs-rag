> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 7g. Disabled or refused: two ways a button says no

> Code at tag [`lesson-7g`](../../../../tree/lesson-7g). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A button that can't do anything right now has two honest shapes. **Disabled** (the HTML `disabled`
attribute) takes it out of the tab order and makes clicks do nothing: right when the reason is on the
screen already and the user can fix it in the next field, like an empty text box. **Refused**
(`aria-disabled="true"`, still a working button) keeps it in the tab order, so a keyboard or
screen-reader user lands on it and hears why: right when the reason lives somewhere else, like "no
matches left today". The mistake is the third shape: a button that looks ready, accepts the click, and
does nothing the user can see. That was bug #180 on `/match` with an empty CV box.

## What was built

- [`src/components/match/match-screen.tsx`](../../../../blob/lesson-7g/src/components/match/match-screen.tsx):
  `empty = !refused && !cv.trim()`. When empty, the button gets real `disabled`, and a muted line,
  "Paste or upload your CV to match.", shows beside it, joined to the button by `aria-describedby`.
  A refusal wins over empty, so the "none left today" button keeps its refused shape.
- [`src/lib/llm/match/words.ts`](../../../../blob/lesson-7g/src/lib/llm/match/words.ts): the line, as
  `MATCH_NEEDS_CV`.
- [`src/app/globals.css`](../../../../blob/lesson-7g/src/app/globals.css): `.btn:disabled` borrows the
  refused look (dashed border, muted text), so both "no" shapes look alike and differ only in focus.
- Tests in [`match-screen.test.tsx`](../../../../blob/lesson-7g/src/components/match/match-screen.test.tsx):
  empty, whitespace, typed text, text from an uploaded PDF, and a refusal over an empty box.

Because the state is derived from the box's text on every render, it doesn't matter how the text
got there: a keystroke, a paste, or the PDF reader filling the box all go through the same `cv` state.

## What was measured

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen: `disabled` while empty | match-screen tests failing when `disabled={empty}` is deleted | 4 of 79 | measured | `pnpm vitest run src/components/match/match-screen.test.tsx` |
| Chosen | horizontal scroll at 360 px | none (scrollWidth 360) | measured | Playwright, `/match` on `pnpm dev` |
| Chosen | button height | 48 px | measured | same |
| Lost: keep it enabled, show the error on press | what the walk saw | "nothing" (#180); the old test showed the error rendering in jsdom, so the gap was not reproduced | observed | issue #180 |

## Pitfalls

- `disabled` hides the button from keyboard users. Fine for "fill the box first", where the box is
  right above it; wrong for a refusal whose reason is elsewhere. Pick per reason, not per page.
- A disabled button's `aria-describedby` is read only when a screen reader reaches it in reading
  mode, so the reason line is visible text too, not only an attribute.
- Trim before testing for empty: a box of spaces is empty to the server (`cv_empty`) and must be
  empty to the button as well.
- Server-rendered HTML comes out disabled too. On a page that can't work without its script anyway,
  that's correct: a no-JS submit would send nothing.

## Exercise

The search page's button is "never disabled" by design (design 07, 3.1) and shows an inline error on
an empty submit instead. Write down, for each of the two pages, why that choice fits it. Then find one
more button in the app that says no, and decide which shape it should have.
