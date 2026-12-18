# Design 14: the home page says why us

**Status: A chosen by the CEO, 2026-12-18.** The build spec is `handoff.md`. B and C stay here as the record.

For PRD 001's amendment "the home page says why us" (2026-12-18, branch `cpo-home-position`). It
re-arranges the home page's first screen and adds one new element: a real quoted reason from the
example match. The Margin system (design 07) is unchanged: no new token, no new colour, no new face.

**Open a mock:** double-click `direction-a.html`, `-b` or `-c`. The black bar at the bottom switches
the state (today's example, example missing → fixed fallback, CV match paused, no corpus numbers), the
theme (auto, light, dark), and dashes around the placeholder copy. The address works too:
`direction-a.html#state=fallback&theme=dark`. Research: `../14-research.md`.

**Copy is placeholder.** Every string marked `data-ph` is mine and short on purpose, so the layout
holds a ~10-word headline and one sub-line. The CMO's words replace them (#122, due 12-19).

## The three directions

| | Idea | 360 × 740, first screen | 1280 |
|---|---|---|---|
| **A. Search first, proof under it** (recommended) | The search keeps the headline and the box. Under it, one card holds the edge line, one real reason from the example match (CV line ↔ Job line, the ad's sentence in serif, `[1]`), a source line that opens the ad's passage with the sentence marked, and **Match my CV**. "Try one" and "Why each result ranked" move below the fold. | Search box ends at 294 px, edge line at 393, example at 629, **Match my CV** at 681 | The card sits in the margin column (380 px), passage open by default |
| **B. One box, two modes, the ad annotated** | A two-tab switch above one box: "Describe a job" (search) or "Paste a CV". The picture is the ad itself, in serif, with the cited sentence marked and the CV line pinned to it in a blue margin note. | All in, example ends at 694 | The annotated ad spans the page, like a crop of the product |
| **C. CV first** | The headline is the CV match. A tall dashed "Paste your CV, or drop a PDF" target leads, a reason under it shows what you get, and search is the second way in ("Or search in plain words"). | All in, search ends at 679 | The reason moves into the margin column |

## Recommendation: A

1. **It keeps search as the front door, which the goal is measured on.** PRD 001's launch check is
   300 searchers in 10 days. The CV match has a daily budget and a per-visitor limit and can be
   paused; C would put the feature most likely to say "paused" in the headline. In A's paused state
   the card keeps its example and says when matching comes back (measured: still above the fold,
   700 px). *judgment*
2. **It shows the edge instead of describing it.** The reason is built from the match page's own
   parts (`.pair`, `.cn`, `.src-btn`, `.cited mark`), so what the first screen promises is exactly
   what `/match` delivers, and the word "checked" sits next to the proof, one tap from the marked
   sentence. (From Linear: real UI as the picture. From Perplexity: "checkable".) *observed* in the mock
3. **It is the cheapest to build.** Every part exists in `globals.css` already; the new CSS is the
   card's layout (about 20 rules). B needs a tablist and a new annotated-ad layout; C reorders the
   page around a component (`.cvbox`) that does not exist yet. *judgment*
4. **It has room to spare.** At 360 × 740, A's last required element ends 59 px above the fold;
   B's ends 46 px above it, and only because its passage is cut short on phones.

What A gives up: B's annotated ad is the strongest picture of the edge at 1280 (the ad is the hero,
our note is in its margin, which is what "Margin" means). If the CPO wants more drama on desktop,
B's annotation can replace A's card in the margin column without changing A's phone layout.

Why not B: tabs hide one door. On a phone the CV door is a tab label, so the CV box is one tap
further, and a visitor who never touches the tabs never sees it. Why not C: see point 1, and the
search (the larger, unlimited audience) drops to the bottom of the first screen.

## What each site taught (details in `../14-research.md`)

- **Kagi:** name the edge, never the competitor; one short trust line ("Free · no sign-up · your CV
  isn't stored"). Kagi's "100% user funded. 0% advertising." is the model.
- **Perplexity:** the frame for our edge is "checkable": a citation is worth more when one tap opens it.
- **Exa:** one sub-line says what is searched and where it comes from (Ashby, as the source), with one
  number (the corpus count). Exa shows no demo; we do, because our edge is visible.
- **Linear:** the real product UI as the picture, not an illustration.

## States (every direction has all four)

| State | What changes |
|---|---|
| `today` | Caption: "Example: an invented CV, today's open ad." The passage has **View the ad**. On the live page the reason is the daily example's own (real ad, invented CV). |
| `fallback` (example missing or stale) | Caption: "Example on invented jobs: CV and ad are made up." No **View the ad** link (there is no ad). Same layout, same heights. |
| `paused` (no match can run today) | **Match my CV** is replaced by "CV matching is paused until 00:00 UTC." and a link to the whole example match. The example stays. |
| `nocorpus` (corpus numbers unavailable) | The sub-line drops the count and the "updated" time; nothing else moves. |

Dark mode is the Margin dark palette (`prefers-color-scheme`, or the mock bar).

## Requirements check (PRD 001 amendment), measured in `measurements.txt`

- At 360 × 740 with no scrolling, the search box, the way into the CV match and the edge line are all
  visible: **48 of 48** direction × state × width × theme runs pass (A today: search 294, CV way in 681, edge line 393 px).
- The CV match entry shows a real quoted reason from the example match: the lines are the committed
  fallback's (`src/lib/match/example/fallback.json`: Quarrylane is invented, and the caption says so
  in the fallback state).
- "Ashby" is on the first screen as the source ("open jobs from companies hiring on Ashby"), with no
  partner wording. The footer's "Not affiliated with or endorsed by Ashby" stays.
- The score formula is off the first screen; "Why each result ranked where it did" is a closed
  disclosure under "Try one", one tap away.
- Claims are /about's only: free ("It is free to use", section 1), no sign-up ("no accounts",
  section 3), the CV isn't stored ("Your CV: Not kept", section 3). "Your CV isn't stored" links to
  `/about#data`. "Checked" is true of the code: a citation that cannot be mapped back to a stored
  sentence of the ad is dropped (`parse-answer.ts`, `droppedCitations`).
- Contrast: lowest text pair 6.83:1 (light), 7.87:1 (dark); nothing under 4.5. No horizontal overflow
  at 360 or 1280. No tap target under 44 px. Every Tab stop shows the focus ring.

## For the engineer

See `handoff.md`.

## Files

`direction-a.html`, `direction-b.html`, `direction-c.html` (inline CSS and JS, no build);
`fonts.css` (the three faces, copied from design 10, shared so they are not pasted three times);
`screenshot.cjs` (checks; `--shots` writes the four committed PNGs, `--all` writes every view into
the git-ignored `screenshots/all/`); `measurements.txt`; `screenshots/direction-a-{360,1280}-{light,dark}.png`.
