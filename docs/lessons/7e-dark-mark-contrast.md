> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 7e. A shared token drifts: the cited mark in dark mode

> Code at tag [`lesson-7e`](../../../../tree/lesson-7e). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

On `/match`, the marked part of a cited passage is the proof that a reason is real. In dark mode
nobody could see it (#141). The mark's fill was `--c-tint`, a token made for a quiet panel (the "How
this search ran" box). A quiet panel fill is meant to be close to the page, and in dark mode
`--c-tint` was 1.11:1 against it. One token served two jobs that want opposite things: the panel wants
to recede and the mark wants to stand out. In light mode the pale blue was good enough for both, so
nobody noticed. In dark mode the two needs pulled apart, and the token followed the panel.

The fix gives each job its own token. `--c-mark` keeps today's light value, so light mode doesn't
change, and gets its own dark value. A test reads `tokens.css` and checks the ratios, because jsdom
computes no colours and a later token change could otherwise bring the bug back unseen.

## What was built

- [`src/app/tokens.css`](../../../../blob/lesson-7e/src/app/tokens.css): `--c-mark`, `#EEF2FF`
  light (unchanged), `#3D4F8F` dark.
- [`src/app/globals.css`](../../../../blob/lesson-7e/src/app/globals.css): `.cited mark` uses
  `--c-mark`. The home page's proof card uses the same rule, so it is fixed too.
- [`src/app/tokens.test.ts`](../../../../blob/lesson-7e/src/app/tokens.test.ts): parses the token
  file and checks the WCAG contrast ratios below.

## What was measured

WCAG 2 contrast ratios, computed from the hex values (`pnpm vitest run src/app/tokens.test.ts`
asserts the thresholds). In both themes Playwright's `getComputedStyle` showed that the passage sits
on `--c-bg` (the body). `--c-surface` is checked too, in case a passage is ever placed on a card.

| Variant (dark) | Fill vs `--c-bg` | Fill vs `--c-surface` | `--c-ink` on fill | Underline (`--c-machine`) on fill | Measured / estimated |
|---|---|---|---|---|---|
| Lost: `--c-tint` `#181D30` (before) | 1.11 | 1.02 | 14.27 | 8.28 | measured |
| Chosen: `#3D4F8F` | 2.40 | 2.20 | 6.61 | 3.84 | measured |
| Lost: `#40528F` | 2.49 | 2.29 | 6.36 | 3.69 | measured |
| Lost: `#34427A` | 1.95 | 1.79 | 8.13 | 4.72 | measured |

The underline is 9.20:1 against the page whichever fill is used. The light fill `#EEF2FF` is only
1.12:1 against white, and that was judged fine there. The pale blue still reads, and the underline
does most of the work.

The target was 3:1 between the fill and the page. A fill that bright (relative luminance ≥ 0.133)
would push the blue underline below 3:1 against the fill (about 2.8:1), so the underline would fade
into the mark. The chosen value is about the brightest fill that keeps the underline at 3:1 on it.
The mark counts as distinct through two cues together: a 2.4:1 fill and a 9.2:1 underline.

## Pitfalls

- **A token named for what it looks like gets reused for anything that looks like that.** "Tint" said
  nothing about purpose, so the mark borrowed it. Name tokens for their job (`--c-mark`).
- **Light mode hides the problem.** A pale fill on white is easy to see, even at 1.12:1. In dark mode
  small differences in luminance are much harder to see, so the same ratio can't be trusted.
- **Contrast goals can conflict.** A brighter fill helps the mark stand out from the page but hurts
  the underline drawn on it. Check every pair that touches, not just the one in the bug report.
- **The Next dev overlay shows up in screenshots.** Hide `nextjs-portal` before capturing.

## Try it

```sh
pnpm vitest run src/app/tokens.test.ts
```

Set the dark `--c-mark` to `#5A6FB8` in `src/app/tokens.css` and run it again. Which assertion fails,
and why? Then find the brightest fill that keeps all four ratios passing, and decide whether you would
trade the underline's 3:1 for a fill at 3:1.
