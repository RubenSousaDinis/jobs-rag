# Design 12 handoff: the eval page and the about page (PR 12)

For the frontend engineer building `/eval` and `/about`, and for the AI engineer, whose `pnpm eval --save`
has to write three more fields to a saved row (section 5.2). The mock is `design/12-eval-about/index.html`
(one file, no build, no request: open it and pick a view in the bar at the bottom, or put `#eval`,
`#eval-modes`, `#about`, … in the address). The measured numbers are in
`design/12-eval-about/measurements.txt`.

How to read this file: as Design 10's. Where the mock and this file disagree, **this file wins**. Where
this file is silent, copy the mock: its `<style>` block is `src/app/tokens.css` and `src/app/globals.css`
pasted unchanged (parts 1 and 2; `screenshot.cjs` checks them byte for byte), then part 3, "NEW IN
DESIGN 12", which is the specification of every new size, gap and colour. `design/07-search/handoff.md`
and `design/10-match/handoff.md` still hold for everything they cover.

Contents: what is new · 1 scope · 2 tokens · 3 components · 4 screens and addresses · 5 data contract
and number formats · 6 every sentence · 7 the slot table · 8 headings, landmarks, links, keyboard ·
9 decisions, the CTO's decisions of review round 1, and what is still open · 10 what to cut first.

Three things in the mock are **not product**: the bar at the bottom (`.mockbar`), the dashed notes that
start with "Mock:" (`.mocknote`), and the dashed "to be confirmed" boxes (`.tbc`). The product never
renders a `.tbc`: section 6.3 says what each empty slot shows instead, and the view `#about-unset` draws it.

---

## What is new against Design 10

Nothing in the built system changes: no token, no selector and no rule of `globals.css` is edited.
The additions:

| | New | Why the existing parts did not do |
|---|---|---|
| Token | `--strip-h: 12px` | The height of one cell of a rank strip is the one size on `/eval` no token gives |
| Header | A second link, "Eval" (`.nav`), on every page | Design 10 put `/eval` in the footer only. It is the page the project is judged by, so it gets the header. Kept by the CTO (section 9) |
| Footer | A `nav` with two links (three once the repository is public), before the disclaimer | The footer was the disclaimer alone |
| Page kind | A page that is read top to bottom (`main.doc`): numbered sections, a list of them at the top | Search and match are one task each; these two are documents |
| Voice | Unchanged, and applied: sans for what the site says, blue mono for what the machine saved (commits, versions, arithmetic, ranks). **No serif on either page**: the serif is an employer's words, and neither page quotes an ad | |
| Drawing | One: the rank strip (`.strip`), 20 cells for the 20 jobs a question got back. **No chart** | Research note, "What follows": with 2 runs a chart is two dots, and with 50 the table already reads |
| State | A missing number is a dash with words for a screen reader (`.none` + `.vh`). Never `0`, never blank | Old rows lack fields new rows have, and a mode may have no run |
| Colour | None added. Good and bad are words, a filled or outlined tag, and position. No red, green or amber | Handoff 07, section 0 |

---

## 1. What to build, and where

| Route | What | Renders from |
|---|---|---|
| `/eval` | How the search is measured: the latest numbers, what they mean, every saved run, what was tried, every question of the latest run, who wrote the questions, how to run it | `eval/results.json`, the gold file(s), `eval/tried.ts` (new, 5.4), constants |
| `/about` | What the site is, where the jobs come from, what happens to what a visitor types, takedown for employers, the code | Constants (`src/lib/ui/site-facts.ts`, new, 5.5) |

Both pages are **static**: server components with no `"use client"`, no database, no fetch, no
JavaScript needed to read or use them. `<details>` does the three things that open (3.3, 3.6, 3.8), and
fragment links do the jumping. They must build with no `DATABASE_URL` set (plan, PR 12, "Verify").

Also in PR 12: the header link and the footer links on **every** page (3.1), which means
`src/app/layout.tsx` and `src/components/site-nav.tsx` change.

Not in PR 12: `robots` (PR 13 turns indexing on; these two pages should be indexable then, results
pages not), any chart, any client-side sorting or filtering of the tables.

## 2. Tokens

One new token, in `src/app/tokens.css` beside the other sizes:

```css
--strip-h: 12px;   /* the height of one cell of a rank strip */
```

Everything else uses existing tokens: `--col-main` (640), `--col-margin` (380), `--col-pos` (40),
`--gutter` (40), `--space-1` to `--space-7`, `--text-note` (12) to `--text-display` (44), `--tap` (44),
`--c-ink`, `--c-muted`, `--c-line`, `--c-control`, `--c-machine`, `--c-surface`, `--rule`,
`--rule-strong`, `--radius`, `--radius-sm`.

Two breakpoints, the ones the system has: **600 px** (the big numbers grow from 30 to 44 px) and
**1180 px** (the margin appears).

## 3. Components

Class names are the mock's. Append part 3 of the mock's CSS to `globals.css` as Design 10's was,
leaving out the block headed "mock chrome, not product".

### 3.1 Header and footer, on every page

**Header** `nav.nav[aria-label="Site"]`: "Match my CV" (as built, shown only when
`matchLinksShown(process.env)`), then **"Eval"** → `/eval`, always shown. So the `nav` itself is now
always rendered. `aria-current="page"` on the link of the current page. "Eval" is narrower than a
target, so `.nav a` gets `min-width: var(--tap); justify-content: center`. At 320 px the wordmark and
both links fit on one line (measured).

**Footer** `footer.frame > div.foot`: first `nav.foot-nav[aria-label="About this site"]`, then the
disclaimer `<p>`, unchanged. Links, in order:

| Words | To | When |
|---|---|---|
| How the search is measured | `/eval` | always |
| About, privacy and takedown | `/about` | always |
| Source code | the repository | only when `SITE.repoUrl` is set (5.5) |

`aria-current="page"` on the current one. Each is a 44 px target. On a phone they wrap, one or two to
a line, above the disclaimer.

**On `/match`** every one of these links is a plain `<a>`, never `next/link`: the page's leave guard only
sees real navigations (`site-nav.tsx`, top comment). The simplest way to keep that true is to make the
footer links and "Eval" plain `<a>` everywhere: these are full documents and gain nothing from a
client-side transition.

The crawler's `User-Agent` is meant to point at `/about` (spec 5.6), so the page must exist at exactly
that path. **It does not point there yet:** `USER_AGENT` in `src/lib/ashby/client.ts` is
`jobs-rag/<version>` until the site has a domain (PR 13). The sentence of `/about` that speaks of it
therefore has two forms, and that constant decides which is shown (5.5, 6.3).

### 3.2 The page frame: `main.doc`, `section.sec`

```
main.frame.doc#main
  div.split                      head: h1.page-h, p.lead, details.toc-fold | div.side > nav.toc
  section.sec#<id>[aria-labelledby]   × n
    h2.sec-h#<id>-h  >  span.sec-n[aria-hidden] + the title
    p.sec-lead
    h3.sub … h4.mini …
```

- `.sec`: `margin-top: var(--space-7)`. `h2.sec-h`: 20 px / 600. `h3.sub`: 17 px / 600,
  `margin-top: var(--space-6)`. `h4.mini`: 13 px / 600, muted, `margin-top: var(--space-5)`.
- `.sec-n` is the section's number in blue mono. Under 1180 px it sits before the title; from 1180 px
  it hangs in the 40 px column left of the text, where a result's number hangs on the search page. It
  is `aria-hidden`: the list at the top already numbers the sections.
- Text never runs wider than `--col-main`. From 1180 px, three things use the margin: the list of
  sections, the machine's line beside each thing it explains, and the four per-kind columns of the
  runs table.
- Every `p` and `li` has `overflow-wrap: anywhere`, so an unbroken string from a saved row wraps.

### 3.3 The list of sections: `nav.toc`, `details.toc-fold`

Design 10's `nav.index`, with a section number where a verdict stood. It is rendered **twice**, and CSS
shows one:

- **Under 1180 px**: `details.toc-fold` right under the lead, closed. Its `summary` is one 44 px row,
  "On this page", with a chevron. Folded because seven rows of 44 px would push the three numbers off a
  phone's first screen (measured at 360 px: the first number starts at 721 px; with the list open it
  started about 270 px lower).
- **From 1180 px**: `nav.toc` open in the margin beside the head; `details.toc-fold` is `display: none`.

Both carry `aria-label="On this page"`; only one is in the accessibility tree at a time. Each row is a
fragment link (`<a href="#numbers">`). Rows are 44 px under 1180 px and 28 px from there (44 px when
the pointer is coarse), which is the built rule for `.index a`.

### 3.4 The three numbers: `dl.stats`

One `div.stat` per metric: `dt` (the metric's name, blue mono), `dd.stat-n` (the number, 30 px, 44 px
from 600 px, weight 600), `dd.stat-s` (one sentence that says the number as a count), `dd.stat-m.machine`
(the arithmetic, and how much one answer moves it). The number column is 108 px, 164 px from 600 px:
wide enough for "100.0%". From 1180 px `.stat-m` moves to the margin.

The count sentence is the claim; the percentage is its short form. That is why the sentence sits
beside the number and not under a "details" control.

### 3.5 Tables: `table.tbl`

Five tables, one style: mono 12 px column heads in muted ink, a full-ink rule under the head, hairlines
between rows, numbers right-aligned, `white-space: nowrap` on every number. Each has `<th scope>` on
every header cell and a name (`aria-labelledby` or `aria-label`).

| Table | Columns | Rows |
|---|---|---|
| `.tbl.modes` "The latest run of each way of searching" | Search · recall@k · hit@k · MRR | hybrid, vector, text, in that order, **always all three**, then any mode the page does not know |
| `.tbl.kinds` "recall@k by kind of question" | Kind of question · one column per mode that has a run | meaning, exact-term, filter, cv, then **All** |
| `.tbl.runs` (one per series) | Run · recall@k · hit@k · MRR, and from 1180 px: meaning · exact-term · filter · cv | every saved run of the series, newest first |
| `.tbl.delta` (in an entry of section 4) | the series and mode · Before · After · Change | recall@k, hit@k, MRR |
| `.tbl.gold` | Kind of question · Questions · Right answers | the four kinds, then **All** |

**At 360 px (and 320): no table scrolls sideways, and none is turned into cards.** Each fits as a table
because it has at most four columns on a phone:

- `.tbl.runs` has four columns. The first, "Run", stacks the run's three facts in one cell: date (mono),
  way of searching (with its mark), commit (mono, muted). The change against the run before sits
  **under** the recall figure, in blue mono. The four per-kind columns are `display: none` under
  1180 px; they are in the row's data, on a wide screen, and in `eval/results.json`.
- From 1180 px the same cell lays its three facts side by side under "Date · Search · Commit", the
  change sits beside the recall figure in a column of its own (44 px, so figures stay in line), and the
  four per-kind columns appear in the margin, in blue mono, behind the margin's rule. Column widths:
  304 · 144 · 96 · 96 px, then 165 · 85 · 85 · 85 px.
- `.tbl.kinds` with three modes: a column head may wrap ("Both, / fused"), a figure may not. The first
  column takes what is left and wraps.
- `.tbl.modes`: the line under a mode's name (mono: the mode as saved, "what the site runs", the date
  or "no run yet") wraps.

The **marks** before a mode's name are the site's: a dot for "by meaning", a diamond for "by words",
both for the two fused (`i.mk`, `i.mk.mk-dia`, as in a result's note). The name is always beside the
mark.

### 3.6 Earlier runs: `details.rows-more`

A series shows its **latest 10 runs**; the rest are in a native `<details>` under the table, holding a
second table with the same columns and its own name. `summary`: "Show the 15 earlier runs" / "Hide the
15 earlier runs" (two spans, one shown by `[open]`), with a chevron, 44 px tall, underlined like a
link. Nothing is paginated and nothing is dropped: fifty runs are fifty rows.

### 3.7 The rank strip: `span.strip`

The one drawing. 20 cells in a row for the 20 jobs a question got back, best first, with a 1 px
full-ink line after the tenth:

| Cell | Means | Drawn |
|---|---|---|
| `i.on` | a right answer in the top k | filled, `--c-machine` |
| `i.late` | a right answer below the top k (it counts for MRR only) | 2 px outline, `--c-machine` |
| `i` (1 to 10) | another job | filled, `--c-line` |
| `i` (11 to 20) | another job, outside the top k | 1 px outline, `--c-line` |
| `i.void` | a rank that does not exist: fewer than 20 came back | not drawn (`visibility: hidden`) |

Cells are `--strip-h` (12 px) tall, 2 px apart, `border-radius: 1px`; the strip is at most 324 px wide
and shrinks with its column. It is **`aria-hidden`**: the same facts are in words on the line under it
("ranks 3, 4, 8 · first at 3 → 1 ÷ 3 = 0.333"). A key (`p.strip-key`) sits once at the top of section 5.

With `k` other than 10 the dividing line moves to after cell `k`, and with `depth` other than 20 the
number of cells is `depth` (the grid's two `repeat()` counts). Today both are constants; do not build
more than that until a row says otherwise.

The empty cells are under 3:1 against the page on purpose (measured: 1.27 light, 1.35 dark). They are
decoration; the filled and outlined cells (7.24 light, 9.20 dark) and the dividing line (18.58, 15.86)
pass, and the words carry everything.

### 3.8 A question: `li.q`

Section 5 is a **list, not a table**: a question is a sentence, sometimes a paragraph, and a table
column would crush it at 360 px.

```
li.q#<series>-q-<id>
  span.q-id            M05                               blue mono
  div.q-body
    p.q-text           the question                      sans (the project wrote it)
    p.q-filters        with the filters Remote · EU · …   only for a question that has filters
    p.q-found          3 of 3 right answers in the top 10
  div.q-note.machine   span.strip + p (the rank line) + p.others
```

- Under 1180 px the id is a 36 px column and the note sits under the body. From 1180 px the id hangs in
  the 40 px column and the note is in the margin.
- **A question found nowhere in the top k** starts its `p.q-found` with the tag `span.tag.tag-none`
  "None found", then "**0 of 2** right answers in the top 10". The tag is dashed and muted, as "no
  salary data" is on a card: absence, not alarm. The section's opening lines also name every such
  question as a link to its row.
- **A long question** (over 160 characters: the six CV-shaped ones today) is a `details.q-long`. Its
  `summary` shows the text cut at the last whole word before 160 characters, an ellipsis, and "show all
  413 characters" with a chevron; open, the summary is the control alone ("show less", on a 44 px row),
  and the whole text shows under it. The `summary` is at least 44 px tall. A question of 160 characters or fewer is a
  plain `p`.
- Questions are grouped by kind (`section.qgroup`, `h4.qgroup-h`), in the order meaning, exact-term,
  filter, cv. The heading carries the group's own count in blue mono: "13 of 14 right answers in the
  top 10 · 92.9%".
- `p.others` (muted) names another way of searching **only where it found a different number of right
  answers**: "by meaning: 2 of 3". Empty for most questions, absent when only one mode has ranks.

### 3.9 The worked example: `ol.worked`, `dl.calc`, `p.takeaway`

Always from the **synthetic** series, where every ad is invented and its title may be shown. The first
ten jobs the search returned for one question, as a numbered list: rank (blue mono, as a result's
number), title, company; a right answer is in full ink, weight 600, with the tag "Right answer"
(`span.verdict.verdict-strong`); the others are muted. Then one line for ranks 11 to 20. Then the three
metrics computed for this question (`dl.calc`), then one sentence set off by a 2 px ink rule
(`p.takeaway`) that says what the example shows. Beside the list (margin from 1180 px, under it
before): the strip, the rank line, and the row as saved.

The question is the constant `M05` (section 5.3): its three right answers come back third, fourth and
eighth, so recall and hit call it perfect and MRR does not. That disagreement is the point.

After it, "And one the search missed": the first question of the same run with no right answer in the
top k, in two lines and a strip. Left out when the run has none.

### 3.10 What was tried: `ul.tried`, `li.entry`

One entry per change that was measured, newest first. An entry is: a tag for the decision, a title
(`h3`), **What was tried.**, the numbers before and after (`.tbl.delta`, read from the two saved rows
the entry names by commit), the decision in a sentence, optionally **Also tried.**; and the machine's
note (margin from 1180 px): the PR, the two commits, the series, what moved.

**A number is on this page only when a saved row is behind it.** "Also tried." is for something tried
with no saved run: it is words only, with no figure of any kind, and it ends by naming the file where
the account is (`alsoRef`, 5.4), as a link once the repository's address is known.

| Decision | Tag | Class |
|---|---|---|
| kept | Kept | `.verdict.verdict-strong` (filled) |
| not kept | Not kept | `.verdict` (outlined) |
| not measured yet | Not measured yet | `.verdict.verdict-none` (dashed, muted) |

"Not kept" is not styled as failure: an idea that lost is a result. An entry with no numbers has no
table and its note reads "no run to point at".

### 3.11 Commands, files, limits

- `pre.cmd`: mono 13 px in a 1 px `--c-control` box, `white-space: pre-wrap`.
- `ul.files`: path (mono) and what it is (muted); two columns from 600 px (300 px and the rest), stacked
  under it. When `SITE.repoUrl` is set each path is a link to the file on the default branch and a
  44 px target (`ul.files.linked`); when not, plain text.
- `ul.limits`: a list with a short dash before each item and a hairline between items.

### 3.12 `/about`: what is kept, who receives it, the contact box

- `ul.kept`, `li.kept-row`: **a list, not the spec's table**, for the same reason as 3.8. Each row:
  `h3.kept-what` (the thing, in the visitor's words), a tag (`.verdict`: "Not kept" outlined; "Kept" or
  "Kept, as text" filled), `p.kept-why` (one or two plain sentences), `p.kept-how.machine` (the
  mechanism in the spec's words; margin from 1180 px). Filled means something is stored, so the two
  rows a visitor should notice are the two filled ones.
- `dl.sent`: who else receives what, one `div` per receiver (`dt` the name, `dd` what it gets, and a
  smaller `dd` with its retention wording and link once known).
- `div.contact`: the takedown address in a box with a 2 px ink rule on its left: a label ("Takedown
  requests") and a `mailto:` link in mono 16 px, at least 44 px tall, `word-break: break-all` so the
  longest address wraps inside 320 px.
- `div.notice[role="note"]`: the built notice, for "Not affiliated with or endorsed by Ashby".
- `div.points`: short paragraphs that each start with a bold lead-in.

### 3.13 The dash: `span.none`

A value that is missing is `<span class="none" aria-hidden="true">—</span><span class="vh">not
recorded</span>` (or "no run yet", "this run is not in the saved rows", "cannot be computed"). Muted
ink. In `dd.stat-n` the dash is weight 400 and the sentence beside it reads "Not recorded for this
run." A real zero is drawn as `0.0%` or `0.000`, in full ink. No cell is ever left blank.

---

## 4. Screens and addresses

| Address | `<title>` | `description` |
|---|---|---|
| `/eval` | How the search is measured · jobs-rag | Every saved run of the search eval: recall@10, hit@10 and MRR, each question's ranks, and what was tried and dropped. |
| `/about` | About, privacy and takedown · jobs-rag | What jobs-rag is, where its jobs come from, what it keeps of what you type, and how an employer takes a board off it. |

In-page targets (fragment ids). `/eval`: `standing`, `numbers`, `runs`, `tried`, `questions`, `gold`,
`again`; a series is `s1`, `s2`, … in page order, its runs `s1-runs`, its questions `s1-questions`,
one question `s1-q-M05`. `/about`: `what`, `source`, `data`, `takedown`, `code`. These are public
addresses (`/about#takedown` is what an employer gets sent): do not rename them later.

A fragment link moves the focus with the scroll in every current browser; the mock imitates that in
script only because its views are not real pages. `.sec` and `.q` carry `scroll-margin-top`.

The mock's views, for review:

| View | What it shows |
|---|---|
| `#eval` | The day PR 12 lands: the two rows of today plus the one PR 12 saves, with ranks |
| `#eval-numbers`, `-runs`, `-tried`, `-questions`, `-gold` | The same page, opened at that section |
| `#eval-today` | `eval/results.json` exactly as it is now: two rows, no ranks |
| `#eval-modes` | Both series, three ways of searching (every number of the real-ads series invented) |
| `#eval-50` | Fifty saved runs |
| `#eval-worst` | Longest strings, 49 rows, missing numbers, a real zero, an unknown mode and corpus, `k` 5 and `depth` 50, a series with no ranks, markup in a question |
| `#eval-empty` | The results file holds no row |
| `#about` | The page, with the undecided slots drawn as dashed boxes |
| `#about-data`, `-takedown` | The same, opened at that section |
| `#about-unset` | The page as PR 12 builds it while the slots are still empty, and with today's User-Agent |
| `#about-worst` | Every slot filled with the longest plausible value, and section 4 in the form for a User-Agent that names this page |

---

## 5. The data contract, and number formats

### 5.1 A saved row today (`ResultRow`, `eval/score.ts`)

`date`, `commit`, `corpus`, `mode`, `gold { file, version, queries, answers }`, `vectors`, `k`, `depth`,
`recallAtK`, `hitAtK`, `mrr`, `perGroupRecall { meaning, exact-term, filter, cv }`. Two rows exist, both
`corpus: "fixture"`, `mode: "text"`. **A saved row is never edited**, so everything below is optional
and the page must render a row that lacks it.

### 5.2 Fields PR 12 adds to a newly saved row

```ts
// eval/score.ts
export interface SavedQuery {
  /** The gold query's id, e.g. "M05". */
  id: string;
  /** QueryScore.ranks as it is: per right answer, in gold order, the 1-based rank of the first
   *  card carrying it, or null when no returned card does. Its length is the number of answers. */
  ranks: (number | null)[];
  /** How many cards the search returned for this question: 0 to depth. */
  returned: number;
}

export interface SavedExample {
  /** The gold query's id. The constant EXAMPLE_ID (5.3). */
  id: string;
  /** The first k cards returned, in order. */
  cards: { rank: number; title: string; company: string; right: boolean }[];
  /** The right answers that are not among those k cards: rank 11 to depth, or null when not returned. */
  missing: { title: string; company: string; rank: number | null }[];
}

export interface ResultRow {
  // … today's fields, unchanged …
  corpus: "fixture" | "snapshot";            // widened when PR 6b lands; see below
  /** One entry per gold query, in gold order. On every newly saved row, every corpus. */
  perQuery?: SavedQuery[];
  /** On newly saved rows of the fixture corpus only: its ads are synthetic, so titles may be saved. */
  example?: SavedExample;
  /** The corpus the run searched, counted in the database the run searched and never typed in.
   *  jobs = the jobs in it. boards = the companies with at least one job in it, the same count as
   *  `readCorpus().companies` (`src/lib/rag/corpus.ts`: count(distinct company_slug) from jobs).
   *  capturedOn (YYYY-MM-DD) is the day a snapshot was frozen; absent for the fixture corpus. */
  corpusStats?: { jobs: number; boards: number; capturedOn?: string };
}
```

- `runFixtureEval` already holds all of it in memory (`QueryRun.score.ranks`, `QueryRun.top`): `top` is
  3 cards today and has to be the first `k` for the example's question. `returned` is the length of the
  ranked list.
- **`example` must never be written for the snapshot corpus.** Its titles are real ads' titles. A test
  should assert that no row with `corpus !== "fixture"` has `example`.
- `perQuery` holds ids and numbers only, so it is safe on every corpus. The page joins the question's
  text, kind and filters from the gold file by id (5.3). Rejected: saving the question's text on the
  row. It would repeat about 3 KB per run for text that is already in a versioned file.
- The page treats `corpus` and `mode` as strings: a value it does not know is shown as saved, in mono,
  with the words of section 7. It must not throw on one.
- PR 12 saves one new fixture row (`pnpm eval --corpus fixture --save`) so that the page has ranks and
  an example on the day it lands. In the mock that row has the placeholder commit `c12e0a1`.

**The fixture corpus has 199 jobs at 19 companies**, and that is what the mock shows. Counted from
`fixtures/corpus/*.json`: 20 board files hold 200 jobs, of which 199 are listed; one board,
`nimbuskettle`, has no job at all, and `lumenfold` has 11 of which 10 are listed. So 19 companies have
a job, which is the number the home page shows ("199 jobs at 19 companies"); "20 boards" in
`fixtures/corpus/NOTES.md` counts the files. `/eval` and the home page must agree, which is why `boards`
is defined as above and not as the number of files.

What the mock invents, so nobody takes it for a result: of the 30 questions' ranks in `#eval`, four are
real (E06, F01, M05, M10, from lesson 07) and 26 are invented so that they score to the real row
(checked by `screenshot.cjs`: 0.982456, 0.966667, 0.845556). Which other ads fill M05's first ten is
invented too. The real run replaces all of it.

### 5.3 What the page derives, and its constants

**A series** is the rows that share `corpus`, `gold.version`, `k` and `depth`. Numbers are compared
only inside a series. Order on the page: `snapshot` series, then `fixture`, then any other corpus;
inside a corpus, the series with the newest run first. (`k` and `depth` are in the key so that a change
of either can never be read as a change of the search.)

In a series: `latest[mode]` is the last row of that mode in file order. **The headline mode** is the
first of `hybrid`, `vector`, `text` that has a run, else the first mode found. **The run before** a row
is the previous row of the same series and mode in file order; "change" always compares with it.

Constants (one module, e.g. `src/lib/ui/eval-page.ts`):

| Constant | Value |
|---|---|
| `SHOWN_RUNS` | 10 |
| `QUESTION_CUT` | 160 characters |
| `EXAMPLE_ID` | `"M05"` |
| `MODE_ORDER` | `hybrid`, `vector`, `text` |
| Mode names | `hybrid` "Both, fused" / in a sentence "both searches fused" · `vector` "By meaning" / "search by meaning only" · `text` "By words" / "word search only" |
| Corpus names | `snapshot` "Real ads" · `fixture` "Synthetic ads" |
| Kind names | `meaning` "By meaning" · `exact-term` "Exact term" · `filter` "With filters" · `cv` "CV-shaped" |
| Gold files | `fixture` → `GOLD_FIXTURE` from `eval/gold-fixture.ts`; `snapshot` → `eval/gold.ts` (PR 6b) |

**Joining the gold file.** For a series, the questions' text is used only when
`goldVersion(series.gold.file) === series.gold.version` at build time. When it is not (the file changed
after that run), section 5 lists the ids and ranks with "The text of this question is not in the
current gold file." and section 6 says "The gold file of this series is not the current one, so its
questions cannot be listed." A question's filters are shown as the search page's chips name them:
`chipsOf(filters).map((c) => c.label)` from `src/lib/ui/chips.ts`.

**Never shown, on any series:** text of a job ad. For the snapshot series not even titles: the page
shows our question, ranks and numbers.

### 5.4 The entries of "What didn't work, and what did": `eval/tried.ts` (new)

Written by hand, one entry per measured change, newest first. Words are the entry's; numbers are read
from the rows it names, so a typed number can never disagree with the file.

```ts
export interface TriedEntry {
  title: string;
  decision: "kept" | "not_kept" | "unmeasured";
  /** Where it happened, e.g. "PR 5d". Omitted for an unmeasured entry. */
  where?: string;
  /** Commits of the two saved rows compared, as saved in ResultRow.commit. */
  before?: string;
  after?: string;
  /** Needed when a commit has rows of more than one mode. */
  mode?: Mode;
  tried: string;      // after "What was tried."
  decided: string;    // after "Kept." / "Not kept." / "Not measured yet."
  /** After "Also tried.": something tried with no saved run. Words only: no figure (3.10). */
  also?: string;
  /** A path in the repository where the account of `also` is. Shown after it as
   *  "The account is in {alsoRef}." A link when SITE.repoUrl is set, mono text when not. */
  alsoRef?: string;
  /** The machine's last line: what moved, by question id. */
  moved?: string;
}
```

Two tests: every `before` and `after` is the `commit` of a row in `eval/results.json`; and no `also`
contains a digit (the cheapest guard for "words only"), while every entry with `also` has an `alsoRef`
that is a file in the repository. The three entries of today are in section 6.2, word for word.

### 5.5 The facts of `/about` and the footer: `src/lib/ui/site-facts.ts` (new)

```ts
export const SITE = {
  takedownEmail: null as string | null,                         // to be confirmed: Rúben decides it
  repoUrl: null as string | null,                               // to be confirmed: private until launch
  anthropicRetention: null as { words: string; href: string } | null,   // to be confirmed: spec Q4
  voyageRetention: null as { words: string; href: string } | null,      // to be confirmed: spec Q4
  runBy: null as { name: string; href: string } | null,         // optional: with Rúben (section 9)
};
```

Plain constants, not environment variables: they are public facts and belong in the diff that sets
them. What the page shows while one is `null` is in section 6.3. PR 13's checklist should fail while
`takedownEmail` or `repoUrl` is `null`.

**One sentence of `/about` is decided by a constant that is not in `SITE`:** whether the crawler names
this page. It is read from the crawler's own constant, so the page cannot claim what the crawler does
not send:

```ts
import { USER_AGENT } from "@/lib/ashby/client";

/** True once the crawler's User-Agent carries this page's address (spec 5.6). Today USER_AGENT is
 *  `jobs-rag/<version>`, so this is false; PR 13 adds `(+https://<domain>/about)` and it turns true
 *  with no edit here. */
export const CRAWLER_NAMES_ABOUT = USER_AGENT.includes("/about");
```

The two forms of the sentence are in 6.3, section 4. Rejected: a boolean in `SITE`. PR 13 would have to
change two places, and the page could say "names this page" while the crawler did not. A test for each
form (with `USER_AGENT` mocked to each shape) is enough.

### 5.6 Number formats

| What | Format | Example |
|---|---|---|
| A share (recall, hit, per-kind recall) | percent, **one decimal**, always: `(x * 100).toFixed(1) + "%"` | 98.2% · 100.0% · 0.0% |
| MRR | **three decimals**: `x.toFixed(3)` | 0.846 · 1.000 · 0.000 |
| A change of a share | points, one decimal, with a sign; U+2212 for minus; no "%" and no "pp" | +3.5 · −1.8 · 0.0 |
| A change of MRR | three decimals with a sign | +0.033 · −0.012 · 0.000 |
| The arithmetic in the margin | the saved value to four decimals | 56 ÷ 57 = 0.9825 |
| "One answer more or less moves it" | `100 / answers`, one decimal (for hit: `100 / queries`) | 1.8 points |
| A count behind a share | shown only when `share × total` is within 1e-6 of a whole number | 56 of 57 |
| Counts | `toLocaleString("en")` | 5,012 |
| A date | as saved, `YYYY-MM-DD`, in mono. Not reformatted: it is a log | 2026-12-13 |
| A commit, a gold version, a vectors label | as saved, in mono | 4482ec4 · 4482ec4+dirty |
| Missing | the dash of 3.13 | — |

A change of exactly zero at the shown precision reads `0.0` (screen reader: "no change from the run
before"), not "+0.0". A change is spoken as "3.5 points up on the run before" / "1.8 points down on the
run before" through a `.vh` span; the signed figure is `aria-hidden`.

Ranks in a rank line are sorted ascending ("ranks 3, 4, 8"), whatever their order in `ranks`.

---

## 6. Every sentence

`{…}` is a slot (section 7). Quotation marks, apostrophes and dashes are typographic as written here.
Sentences are in page order.

### 6.1 Shared

| Where | Words |
|---|---|
| Header | Match my CV · Eval |
| Footer links | How the search is measured · About, privacy and takedown · Source code |
| Footer | Jobs come from public job boards hosted on Ashby. Not affiliated with or endorsed by Ashby. |
| Folded list of sections | On this page |
| Skip link | Skip to content |

### 6.2 `/eval`

**Head**

- h1: How the search is measured
- Lead: A fixed list of questions, each with the jobs that are right answers, written down before any
  result was seen. After a change to the search, the same questions are asked again. Every saved run is
  on this page, and a run is never edited or removed.
- Sections: 1 Where it stands · 2 What the three numbers mean · 3 Every saved run · 4 What didn’t work,
  and what did · 5 Each question of the latest run · 6 Who wrote the questions, and what the numbers do
  not say · 7 Run it yourself

**1 Where it stands**

- One series: The latest saved run. One series so far: one set of questions over one set of ads.
- More than one: The latest run of each series. A series is one set of questions over one set of ads:
  numbers from different series are never compared.
- Per series, h3: On real ads / On synthetic ads / On the corpus “{corpus}”
- Under it (muted), then " · {queries} questions · {answers} right answers":
  - fixture with stats: {jobs} job ads this project wrote itself, at {boards} invented companies
  - fixture without: Job ads this project wrote itself, at invented companies
  - snapshot with stats: {jobs} real job ads from {boards} public boards, copied once on {capturedOn}
    and not changed since
  - snapshot without: Real job ads from public boards, copied once and not changed since
  - unknown corpus: No description: this page does not know this corpus
  - {jobs} and {boards} are `corpusStats` of the saved row (5.2), never typed. Today's fixture corpus
    gives "199 job ads this project wrote itself, at 19 invented companies".
- Which numbers these are:
  - headline mode `hybrid`: These three numbers are for **both searches fused**, which is what the site
    runs.
  - `vector` or `text`, the only mode with a run: These three numbers are for **word search only**, the
    one way of searching with a run. The site itself runs both searches fused, and that has no run yet.
  - `vector` or `text`, others have runs too: These three numbers are for **search by meaning only**.
    The site itself runs both searches fused, and that has no run yet.
  - unknown mode: These three numbers are for the mode saved as `{mode}`, which this page does not know.
- The three numbers. **This is how each metric is explained in two lines where it is first met**: the
  sentence, then the machine's two lines.

  | Metric | Sentence | Machine, line 1 | Machine, line 2 |
  |---|---|---|---|
  | recall@{k} | {found} of the {answers} right answers came back in the top {k} results. | {found} ÷ {answers} = {recallAtK, 4 decimals} | one answer more or less moves it {100 ÷ answers} points |
  | hit@{k} | {hits} of the {queries} questions got at least one right answer in the top {k}. | {hits} ÷ {queries} = {hitAtK, 4 decimals} | one question more or less moves it {100 ÷ queries} points |
  | MRR | 1.000 would mean the first result is always a right answer. 0.500 is the score when the first right answer is always second. | the mean of {queries} values of 1 ÷ rank | looks at all {depth} results returned, not only {k} |

  When the count is not a whole number: "Of the {answers} right answers, this share came back in the
  top {k} results." / "Of the {queries} questions, this share got at least one right answer in the top
  {k}.", and machine line 1 is the value alone. When the value is missing: sentence "Not recorded for
  this run.", machine "no value in the saved row".
- Run line (blue mono): latest run {date} · commit {commit} · {mode} · corpus {corpus} · gold
  {gold.version} · top {k} of {depth} returned · vectors {vectors}
- The caution, a `.notice` **directly under the numbers** (bold first line, then the rest):
  - fixture, no real-ads series yet: **These numbers are higher than real ads will give.** This project
    wrote these ads itself, so they are cleaner than real ones, and there are few of them. This series
    is the check anyone can run again with no keys. The series on real ads has no run yet.
  - fixture, a real-ads series exists: **Higher than the numbers on real ads, as expected.** This
    project wrote these ads itself, so they are cleaner than real ones, and there are few of them. This
    series is the check anyone can run again with no keys. The series on real ads is the result.
  - snapshot: **You cannot fully reproduce this series.** The real ads are not published: they belong
    to the employers who wrote them. The repository lists which ads were used (board, job id, address,
    content hash, capture date) and can fetch those that are still open, but jobs close, so the set
    shrinks with time.
  - unknown corpus: **This page does not know this corpus.** Its rows are shown as saved, with no
    description.
- h4: The latest run of each way of searching. Column heads: Search · recall@{k} · hit@{k} · MRR. Under
  a mode's name, in blue mono: {mode} · what the site runs (hybrid only) · {date}, or … · no run yet.
  The headline mode's name is weight 600; a mode with no run is muted with three dashes ("no run yet").
- h4: recall@{k} by kind of question. Column heads: Kind of question, then a mode name per column.
  Under a kind's name: {n} questions · {n} right answers. Last row: **All**.

**2 What the three numbers mean**

- Lead: For each question the search returns {depth} jobs, best first. The three numbers ask where the
  right answers landed in that list.
- The definitions (`dl.defs`), **two lines each at 640 px**:
  - recall@{k}: Of all the right answers, the share that came back in the top {k} results. It is
    counted per answer, so a question with seven right jobs weighs seven times a question with one.
  - hit@{k}: The share of questions with at least one right answer in the top {k}. It is forgiving: one
    right job found out of seven counts the same as seven.
  - MRR, with "mean reciprocal rank" beside the name: For each question, 1 divided by the rank of the
    first right answer: 1 if it is first, 0.5 if second, 0.25 if fourth, 0 if none is among the {depth}
    returned. Then the mean over the questions. It sees what recall cannot: a right answer at rank 1
    beats one at rank 9.
- h3: One question, worked through
- Lead: From the synthetic series, where every ad is invented and can be shown. Run of {date}, {mode in
  a sentence}.
- The question: {id} “{query}”
- It has {n} right answers. These are the first {k} of the {returned} jobs the search returned.
- Tag on a right answer: Right answer
- Last line of the list: Ranks {k + 1} to {returned}: no right answer among them. Or, one line per
  entry of `missing`: {title} · {company}: rank {rank}, below the top {k} / {title} · {company}: not
  among the {returned} returned
- Beside the list (mono): the rank line, then: saved as: { id: "{id}", ranks: [{ranks}], returned:
  {returned} }
- recall@{k}: {found} of its {n} right answers are in the top {k}, so this question gives {found} of
  the {total found} found, out of {answers}: {recall}.
- hit@{k}: At least one is in the top {k}, so it is one of the {hits} questions that count, out of
  {queries}: {hit}. / None is in the top {k}, so it does not count.
- MRR: The first right answer is {third}, so this question scores 1 ÷ {first} = {0.333}. The mean of
  the {queries} such scores is {mrr}. / No right answer is among the {returned} returned, so this
  question adds 0. The mean of …
- The takeaway, by case:
  - all found, first at 1: Every right answer is in the top {k}, and the first result is one of them.
    On this question the three numbers agree.
  - all found, first lower (M05 today): Recall calls this question perfect. MRR does not: {first − 1}
    jobs that are not right answers sit above the first right one, and a person would read past them.
  - some found: Hit counts this question as found. Recall does not let it off: {n − found} of its {n}
    right answers are missing from the top {k}.
  - none found: All three numbers count this question as a miss.
- h3: And one the search missed. {id} “{query, cut at 200 characters}”. Then one of:
  - Its one right answer is not among the {returned} jobs returned.
  - Not one of its {n} right answers is among the {returned} jobs returned.
  - Its one right answer came back at rank {first}, below the top {k}.
  - Its right answers came back below the top {k}, the first at rank {first}.
  - The search returned nothing for it.

  followed by: recall@{k}: 0 of {n}. hit@{k}: no. MRR: 0. (or "MRR: 1 ÷ {first} = {rr}, because MRR
  looks at all {depth} returned.")
- No saved run has an example: h3 as above, then (muted) No saved run carries a worked example yet. It
  appears with the next saved run of the synthetic series.

**3 Every saved run**

- Lead: One row for each saved run, newest first. Under a recall figure, the small number is its
  change, in points, from the run before it in the same series with the same way of searching. (From
  1180 px only, appended:) On a wide screen the margin adds recall for each kind of question.
- Per series, h3: {Real ads / Synthetic ads / Corpus “{corpus}”}: {n} runs (1 run)
- Under it (blue mono): corpus {corpus} · gold {gold.version} · {gold.file} · {queries} questions ·
  {answers} right answers · top {k} of {depth}
- Column heads: Run (under 1180 px) / Date · Search · Commit (from 1180 px) · recall@{k} · hit@{k} ·
  MRR · meaning · exact-term · filter · cv
- Table names: {series}: the {n} saved runs, newest first / {series}: the latest 10 of {n} saved runs,
  newest first / {series}: the {m} earlier runs, newest first
- Show the {m} earlier runs / Hide the {m} earlier runs
- Last line (small, muted): A run saved at a commit marked `+dirty` had changes that were not committed.

**4 What didn’t work, and what did**

- Lead: Each change to the search that was measured: what was tried, the numbers before and after, and
  what was decided. An entry stays here whichever way it went.
- Lead-ins: What was tried. · Kept. / Not kept. / Not measured yet. · Also tried.
- Table head: {Series name}, {mode in a sentence} · Before · After · Change (the first head is "Metric"
  when neither run is in the file). Table name: {title}: the numbers before and after.
- Machine's note: {where} · runs {before} → {after} / {date} · corpus {corpus} · {mode} · gold
  {gold.version} / {moved}. When one of the two runs is not in the file: one of the two runs is not in
  the saved rows. With no runs at all: no run to point at.
- The file has no row: Nothing has been measured yet, so there is nothing to list.

The three entries of today (`eval/tried.ts`):

1. **Kept** · Common words inside a filtered search · PR 5d · before `db524d0`, after `4482ec4`
   - What was tried. Word search drops the words that appear in more than 10% of passages, such as
     “senior” and “engineer”. When the filters leave only a few jobs, those dropped words now get a
     second pass.
   - Kept. One question changed: F01, a filtered search for “senior software engineer”, went from
     nothing returned to both right jobs at ranks 1 and 2. No other question moved.
   - Also tried. A lower threshold for dropping common words fixed the same question. Not kept: one
     question is not a reason to retune a rule that every search uses. It was tried by hand and no run
     was saved, so no number is shown for it. The account is in
     `docs/lessons/07-measuring-retrieval.md`. (`alsoRef`; the path is a link when `SITE.repoUrl` is
     set. No figure in this paragraph: CTO, round 1.)
   - moved: F01: 0 of 2 → 2 of 2 · no other question moved
2. **Not measured yet** · Rerank
   - What was tried. A second model reads the first results and puts them in a new order.
   - Not measured yet. No run in this project yet.
3. **Not measured yet** · Contextual retrieval
   - What was tried. Before a passage is embedded, a model writes one sentence that places it in its ad.
   - Not measured yet. No run in this project yet.

Entries 2 and 3 end there while spec Q9 (may the lessons quote the earlier project's findings?) is open with Rúben.
**The form for a yes**, for both entries, not on the page until then: "No run in this project yet. In
the earlier project this one grew from, it did not improve the numbers, so it is left out here until a
run says otherwise." If the answer is no, nothing changes.

The entries marked "Mock: an example of a filled entry" in `#eval-modes`, `#eval-50` and `#eval-worst`
are **not results** and must not be copied into `eval/tried.ts`.

**5 Each question of the latest run**

- Lead: Every question, with where each of its right answers ranked. A strip is the {depth} jobs the
  search returned for the question, best first.
- Key: a right answer in the top {k} · a right answer below the top {k}: it counts for MRR only ·
  another job · where the top {k} ends
- Per series, h3: {Real ads / Synthetic ads}: {mode in a sentence}, run of {date}
- **{hits} of the {n} questions** found at least one right answer in the top {k}. then one of: None
  found nothing. / One found none: {id}. / {m} found none: {id}, {id}, … (at most 12 ids, each a link
  to its row, then ", and {m − 12} more")
- Against the run before, one of:
  - This is the first run of this way of searching in this series, so there is no run to compare it with.
  - The run before it ({date}, commit `{commit}`) was saved before ranks were kept, so the questions
    that moved cannot be listed.
  - Against the run before it ({date}, commit `{commit}`): no right answer changed rank.
  - Against the run before it ({date}, commit `{commit}`), **{m} questions moved**: {id} from ranks 2,
    3, 5 to ranks 1, 2, 5; … (at most 6, each id a link, then "; and {m − 6} more". A side reads "rank
    4", "ranks 1, 2", "rank 2 (1 not returned)" or "not returned".)
- When another mode has ranks (small, muted): Under a question, a grey line names another way of
  searching only where it found a different number of right answers.
- Group heading: {kind name}, and in blue mono: {found} of {answers} right answers in the top {k} ·
  {share}. A question whose id the gold file lacks goes under: Questions not in the current gold file.
- A question: {id} · the question · with the filters {label} · {label} · … · **{found} of {n}** right
  answers in the top {k} (1 right answer). Tag when found is 0: None found.
- A long question: {the cut text}… show all {n} characters / show less
- The rank line, one of:
  - rank 1 · first at 1 → 1.000
  - ranks 3, 4, 8 · first at 3 → 1 ÷ 3 = 0.333
  - ranks 2, 14 · 14 is below the top 10 · first at 2 → 1 ÷ 2 = 0.500
  - rank 14 · below the top 10 · first at 14 → 1 ÷ 14 = 0.071
  - ranks 1, 2 · 1 not in the 20 returned · first at 1 → 1.000
  - not in the 20 returned → counts as 0
  - the search returned nothing → counts as 0
- Another mode's line: by meaning: 2 of 3 · by words: 1 of 3
- The run has no `perQuery` (every row of today), a `.notice`: **The ranks of this run were not
  saved.** It was saved before this page kept the rank of each right answer, and a saved run is never
  edited. Its totals are in the table above. The next saved run of this series will list every question
  here.
- Question text unavailable: The text of this question is not in the current gold file.

**6 Who wrote the questions, and what the numbers do not say**

- Per series, h3: {Real ads / Synthetic ads}: {queries} questions, {answers} right answers
- Under it (blue mono): {gold.file} · version {gold.version}
- Table: Kind of question · Questions · Right answers. Under each kind's name, what it is, then an
  example "e.g. {id} “{query}”" (the first question of the kind under 70 characters; for a filtered
  one, " with {label} · {label} · {label} …"; for CV-shaped, the first 64 characters and "…"):
  - By meaning: The right ads avoid the searcher’s words, or say them only in passing.
  - Exact term: A term that has to match as written: a language, a certificate, a company’s name.
  - With filters: Structured filters are part of the question, and the words must match too.
  - CV-shaped: A paragraph about an invented person, sent whole as the question.
- **Who decided the right answers.** (fixture) One person, by reading every ad of the corpus, not by
  running the search. An ad is a right answer only if someone typing the question would want to apply
  to it. The ads that came close, and why each was left out, are written beside the question in the
  file.
- **Who decided the right answers.** (snapshot; the AI engineer rewrites this paragraph in PR 6b,
  section 9) One person, from a pool: word search,
  search by meaning and the two fused each returned their top 20, and the right ones were marked among
  those. A right job that none of the three returned could not be marked, so recall on this series can
  be too kind to the search.
- **The rule.** The questions and their right answers do not change once a result has been seen. A
  changed set gets a new version and starts a new series, so a number is only ever compared with
  numbers from the same questions.
- h3: What these numbers do not say
  - (only while every run is word search) Only word search has a run. What search by meaning adds, and
    what the two fused add, is not measured yet.
  - (while a fixture series exists) The synthetic corpus is small: 199 ads, about ten for each company.
    Word search often finds the right company before the right role, and with so few ads per company
    the right role lands in the top 10 anyway. On real boards with hundreds of ads it will not.
  - One person decided what a right answer is. Another person would draw some of the lines elsewhere.
  - The sample is small. With {answers} right answers, one answer more or less moves recall@{k} by
    {100 ÷ answers} points, so a change of a point or two between two runs is one or two answers, not a
    trend. ({answers} and {k} of the first series on the page.)
  - They measure the search, not the reasons a CV match writes. Those are not measured yet.

**7 Run it yourself**

- The synthetic series needs no key and no account: Docker, Node 22 and pnpm 9. The run is the same
  every time for the same commit.
- The commands, three lines: `pnpm install` / `docker compose up -d db` / `pnpm eval --corpus fixture`
- It loads the synthetic ads into a database of its own, asks every question, prints the rank of every
  right answer, and removes the database. It writes nothing unless `--save` is added. This page is
  rendered from the first file below, and nothing else.
- Files: `eval/results.json` every saved run, at full precision · `eval/gold-fixture.ts` the questions,
  their right answers, and the near misses · `eval/score.ts` how the three numbers are computed ·
  `docs/lessons/07-measuring-retrieval.md` the lesson: why it is measured this way

**The file holds no row** (`#eval-empty`): sections 1, 2, 4 and 7 only, numbered 1 to 4. Section 1 is a
`.notice`: **No run has been saved yet.** This page lists every saved run of the eval, and the file it
reads holds none. The questions exist; the first saved run will appear here.

### 6.3 `/about`

**Head**

- h1: About jobs-rag
- Lead: A search over the open jobs that companies publish on their public job boards. Ask in plain
  words, and see why each result ranked where it did.
- Sections: 1 What it is · 2 Where the jobs come from · 3 What happens to what you type · 4 Employers:
  taking your jobs off this site · 5 The code

**1 What it is**

- You search the way you would ask a person: “remote backend roles in the EU over €100k”. A model reads
  the sentence into filters you can change, and the search then looks for the meaning of your words and
  for the words themselves.
- You can also paste your CV. A model reads it against the open jobs closest to it and says which fit,
  with each reason tied to a passage of the ad.
- Nothing here is meant to be taken on trust. Every search can show how it ran, [the search is measured
  against a fixed list of questions](/eval), and [the code is public](#code).
- It is free to use, within daily limits that keep its costs fixed. {It is run by [{name}]({href}).}

**2 Where the jobs come from**

- Lead: Every job on this site comes from a public job board that an employer hosts on Ashby, a hiring
  platform. Once a day this site reads each board’s public list of open jobs.
- **What is shown.** The job’s title, company, location and pay as the employer published them, and
  short passages of the ad. Never the whole ad.
- **Where you apply.** On the employer’s own page, hosted on Ashby. Every result links there. This site
  has no application form.
- **How fresh it is.** Each board is read once a day. A job the employer closes or unlists is gone from
  here after the next daily read.
- **Whose words they are.** The ads belong to the employers who wrote them.
- Notice: **Not affiliated with or endorsed by Ashby.** “Ashby” is the trademark of its owner. It is
  named here only to say where the job boards are hosted.

**3 What happens to what you type**

- Lead: This site has no accounts, no analytics cookies and no third-party scripts. This is everything
  it keeps and does not keep.
- The six rows. The spec's table (section 11) is on the left; the page's words must say no less than
  it, **and no less than the code stores**. The last two rows say more than the spec's table because
  the code does: `llm_usage` has `at` (a timestamp to the second), `kind` and `ip_hash`, and
  `src/lib/llm/budget.ts` writes all three with every model call (checked in review round 1).

  | Spec §11: data · stored? | h3 | Tag | Plain words | Machine's line |
  |---|---|---|---|---|
  | CV text · No | Your CV | Not kept | It is held in memory for the one request that matches it. It is not written to the database, to the logs or to the cache. | in memory for one request · not in the database, not in logs, not in the cache |
  | CV-derived profile and CV embeddings · No | What is drafted from your CV: a short profile, search phrases and their embeddings | Not kept | The same: in memory for that one request. The cache that speeds up repeated searches is skipped for them. | the query cache is bypassed for CV-derived queries |
  | The match result · No | The result of a CV match | Not kept | It is sent to your browser and nowhere else. It lives in that tab: a reload loses it. | returned to the browser only |
  | Search queries · Yes, text only | What you type in the search box | Kept, as text | The text is stored with no network address, no session and no time finer than the day. It is used to answer repeated searches faster, and to grow the list of questions the search is measured with. | table query_cache: the text and a date · no IP, no session, no timestamp finer than a day |
  | IP address · No | Your network (IP) address | Not kept | The address itself is never stored. What is stored is a scramble of it that changes daily, in two places: with the counts for the daily limits, and with the usage counters below, next to each call to a model. Because it changes every day, one day’s scramble cannot be matched with another’s. | a salted HMAC of the address, in rate_limits and in llm_usage.ip_hash · the salt rotates daily, so hashes cannot be joined across days |
  | Usage counters · Yes | Usage counters | Kept | For each call to a model: when it was made, to the second, what it was for (reading a search or matching a CV), tokens, cost, time taken, which model, how it ended, and that day’s scramble of the network address it came from. Nothing of what was typed or pasted. | table llm_usage: at (to the second), kind, model, tokens, cost, ms, outcome, ip_hash (the daily hash) |

- h3: Who else receives it
- Lead: Two companies run the models this site uses. The match page says this before you send a CV.
- **Anthropic.** Your CV, when you ask for a match: its models read it twice. Your search sentence,
  when a model reads it into filters. {anthropicRetention.words} [Anthropic’s terms on what it
  keeps]({href})
- **Voyage AI.** The three search phrases drafted from your CV, and your search sentence, to search by
  meaning. {voyageRetention.words} [Voyage AI’s terms on what it keeps]({href})
- **This site’s own search server.** Your search sentence, and the three search phrases drafted from a
  CV. It never receives the CV, the profile or a network address, and it does not log what requests
  contain.
- **What is removed first.** Before a CV leaves this site, e-mail addresses, phone numbers and links
  are removed from it. Not your name or street address: delete those yourself if you prefer.

These agree with the match page's "Before you send it" as built (`src/lib/llm/match/words.ts`,
`FORM_WORDS.privacy`): "read it twice", "three search phrases", "e-mail addresses, phone numbers and
links", "Not your name or street address: delete those yourself if you prefer", "a scramble of your
network address that changes daily", "a reload loses it". If one of the two changes, change both.
The match page says, before a CV is sent, "Only counters (tokens, cost, time) and a scramble of your
network address that changes daily" and, in the margin, "kept afterwards: counters and a daily hash of
your IP address". `/about` must never say less than that: the "Usage counters" row names the scramble
and the time of the call, and the "Your network (IP) address" row names both places the scramble is
stored. "Not kept" stays the tag of the address row, because the address itself is not stored.

**4 Employers: taking your jobs off this site**

- Lead: If you are an employer and do not want your job board on this site, write to the address below
  and name the board. Its address on Ashby is enough.
- Box: Takedown requests · {takedownEmail} as a `mailto:` link
- **What happens then.** The board is blocked. It and its jobs are removed within one crawl, and the
  crawl runs once a day. A blocked board stays off this site.
- **To remove one job and keep the rest.** Close or unlist it on Ashby. It leaves this site at the next
  daily crawl, with nothing to ask.
- The last paragraph has two forms, chosen by `CRAWLER_NAMES_ABOUT` (5.5), that is by `USER_AGENT` in
  `src/lib/ashby/client.ts`. Only the lead-in and the first sentence differ:
  - **today** (`false`: the User-Agent is `jobs-rag/<version>`; drawn in `#about` and `#about-unset`):
    **How the boards are read.** The crawler names itself in its User-Agent.
  - **once the User-Agent carries this page's address** (`true`, PR 13; drawn in `#about-worst`):
    **If you found this page in your server’s logs.** The crawler that reads the boards names itself
    and this page in its User-Agent.
  - then, in both: It reads only what a board publishes to everyone, once a day, at most two requests
    at a time, and it asks whether a board has changed before reading it again.

  The lead-in changes with the sentence because "If you found this page in your server's logs" is only
  true once the logs can lead here.

**5 The code**

- The whole project is public: the code, the tests, every measurement, and a lesson for each step of
  building it.
- [The repository]({repoUrl}) (`a.link`)
- Small, muted: The code is under the MIT licence. The lessons and the synthetic job ads are under CC
  BY 4.0. Real job ads are not in the repository.

**While a slot of `SITE` is `null`** (`#about-unset`). Nothing is invented and no box is drawn:

| Slot | What the page shows |
|---|---|
| `takedownEmail` | In the box, under "Takedown requests": The address for takedown requests is not published yet. |
| `repoUrl` | Section 5, first sentence: The whole project is made public when the site launches: the code, the tests, every measurement, and a lesson for each step of building it. Then, in place of the link: The repository is not open yet. In section 1 the link to `#code` reads "the code is published when the site launches". No "Source code" in the footer. The four paths on `/eval` are text. |
| `anthropicRetention`, `voyageRetention` | That `dd` is left out. What the provider receives is still said. |
| `runBy` | That sentence is left out. |

---

## 7. The slot table: what each slot shows when its field is missing or odd

All of these are drawn in `#eval-worst` or `#about-worst`.

### `/eval`

| Part of the page | Field | Missing or odd | Shows |
|---|---|---|---|
| Series, its order and name | `corpus`, `gold.version`, `k`, `depth` | a corpus the page does not know | h3 "On the corpus “{corpus}”", "No description: this page does not know this corpus", the notice of 6.2, placed after the known corpora |
| Corpus description | `corpusStats` of the series' newest row that has it | absent (every row of today) | the description without counts |
| Questions and answers counts | `gold.queries`, `gold.answers` | always present | |
| Which numbers these are | derived: headline mode | a mode the page does not know | "the mode saved as `{mode}`, which this page does not know"; the mode's name is the saved string in mono, with no mark |
| The three big numbers | `recallAtK`, `hitAtK`, `mrr` of the headline run | absent or not a finite number | the dash, weight 400; "Not recorded for this run."; "no value in the saved row" |
| | | a real 0 | 0.0% / 0.000 in full ink, and the count sentence: "0 of the 23 right answers…" |
| | | share × total is not whole | the sentence without a count; the value alone in the margin |
| | | 1 | 100.0% (the column is wide enough) / 1.000 |
| Run line | `date`, `commit`, `mode`, `corpus`, `gold.version`, `k`, `depth`, `vectors` | `vectors` absent | "vectors not recorded" |
| | | a long `vectors` label, `commit` with `+dirty` | wraps (`overflow-wrap: anywhere`) |
| Latest run of each mode | `latest[mode]` | no run of a mode | the row stays: muted name, "no run yet", three dashes |
| | | a value absent on that run | a dash in that cell ("not recorded") |
| | | a mode the page does not know | an extra row after the three, named as saved |
| recall by kind | `perGroupRecall[kind]` of each mode's latest run | a kind absent, or the object absent | a dash in that cell |
| | the count under it: gold file, by kind | gold version is not the file's | the share without "x of y" |
| Worked example | `example` and `perQuery` of the fixture series' headline run | absent | "No saved run carries a worked example yet…" |
| | `example.cards` | fewer than `k` | the rows there are; the line under them uses `returned` |
| | `example.missing` | not empty | one line per entry, in place of "Ranks 11 to 20…" |
| "One the search missed" | the first `perQuery` entry with no rank ≤ `k` | none | the block is left out |
| Runs table | every row of the series | more than 10 | 10, then "Show the {m} earlier runs" |
| | `recallAtK`, `hitAtK`, `mrr`, `perGroupRecall[kind]` | absent | a dash in that cell; no change is shown for that row, nor for the row after it |
| | change | no run before in the same series and mode | nothing (an empty span, so figures stay in line) |
| | `commit` | `+dirty`, or long | as saved; wraps; the note under the tables explains `+dirty` |
| An entry of section 4 | `before`, `after` → rows by `commit` (and `mode`) | a commit that is not in the file | a dash in that column ("this run is not in the saved rows"), a dash for the change ("cannot be computed"), and the note "one of the two runs is not in the saved rows" |
| | `before` and `after` omitted | | no table; the note is "no run to point at" |
| | `title`, `tried`, `decided`, `also`, `moved` | very long, or unbroken | wraps inside the column |
| | `alsoRef` | `SITE.repoUrl` is `null` | the path as mono text, not a link |
| Questions of a series | `perQuery` of the headline run | absent | the notice "The ranks of this run were not saved." |
| A question's text, kind, filters | gold file, by `perQuery[].id` | the id is not in the gold file, or the version differs | "The text of this question is not in the current gold file.", under "Questions not in the current gold file" |
| | `query` | over 160 characters (to 2,000) | cut, with "show all {n} characters" |
| | | unbroken, or with markup in it | wraps; rendered as text, never as HTML (`<script>` in a question shows as those characters) |
| | `filters` | 17 of them | one wrapping line, " · " between labels |
| A question's ranks | `perQuery[].ranks` | all `null` | tag "None found", "0 of {n}", "not in the {returned} returned → counts as 0" |
| | | 12 answers | the rank line wraps; the strip is still 20 cells |
| | | a rank over `k` | an outlined cell, and "… is below the top {k}" |
| | `perQuery[].returned` | 0 | no cells drawn, "the search returned nothing → counts as 0" |
| | | under `depth` | the cells past it are not drawn; the words say "the 14 returned" |
| What moved | `perQuery` of the run before | absent | "…was saved before ranks were kept…" |
| Gold table | the gold file | version differs, or the file is not known | "The gold file of this series is not the current one, so its questions cannot be listed." |
| Paths | `SITE.repoUrl` | `null` | text, not links |
| The whole page | `eval/results.json` | `[]` | 6.2, "The file holds no row" |
| | | not valid JSON, or a row without `corpus`, `mode`, `gold`, `k` or `depth` | **the build fails.** A broken results file must not publish a page that looks fine |

### `/about`

| Part of the page | From | Missing or odd | Shows |
|---|---|---|---|
| Every sentence | constant (6.3) | | |
| "It is run by…" | `SITE.runBy` | `null` | left out |
| Retention wording and link, twice | `SITE.anthropicRetention`, `SITE.voyageRetention` | `null` | left out |
| | | long wording, long address | wraps; the link's words are fixed, the address is never shown |
| Takedown address | `SITE.takedownEmail` | `null` | "The address for takedown requests is not published yet." |
| | | 80 characters | breaks anywhere inside the box, at 320 px too |
| Repository link, footer "Source code" | `SITE.repoUrl` | `null` | the words of 6.3; no footer link |
| Section 4, last paragraph | `CRAWLER_NAMES_ABOUT`, from `USER_AGENT` (5.5) | `false` (today) | "**How the boards are read.** The crawler names itself in its User-Agent. …" |
| | | `true` (PR 13) | "**If you found this page in your server’s logs.** The crawler that reads the boards names itself and this page in its User-Agent. …" |
| "Match my CV" in the header | `matchLinksShown(process.env)` | off | left out; "Eval" stays |

---

## 8. Headings, landmarks, links, keyboard

**Landmarks**, the same on both pages: skip link → `header` (banner) with `nav[aria-label="Site"]` →
`main#main` → `footer` (contentinfo) with `nav[aria-label="About this site"]`. In `main`, one
`nav[aria-label="On this page"]` (two in the markup, one shown). Every `section.sec` is a region named
by its `h2`.

**Heading order.** One `h1`. No level is skipped (checked on every view).

```
/eval
h1 How the search is measured
  h2 Where it stands
    h3 On synthetic ads                       (one per series)
      h4 The latest run of each way of searching
      h4 recall@10 by kind of question
  h2 What the three numbers mean
    h3 One question, worked through
    h3 And one the search missed
  h2 Every saved run
    h3 Synthetic ads: 3 runs                  (one per series)
  h2 What didn’t work, and what did
    h3 Common words inside a filtered search  (one per entry)
  h2 Each question of the latest run
    h3 Synthetic ads: word search only, run of 2026-12-14
      h4 By meaning · Exact term · With filters · CV-shaped
  h2 Who wrote the questions, and what the numbers do not say
    h3 Synthetic ads: 30 questions, 57 right answers
    h3 What these numbers do not say
  h2 Run it yourself

/about
h1 About jobs-rag
  h2 What it is
  h2 Where the jobs come from
  h2 What happens to what you type
    h3 Your CV · … · Usage counters           (the six rows)
    h3 Who else receives it
  h2 Employers: taking your jobs off this site
  h2 The code
```

**What is a link.**

| Link | To | Kind |
|---|---|---|
| Wordmark | `/` | as built |
| Match my CV, Eval | `/match`, `/eval` | header |
| The rows of "On this page" | a section of the page | fragment |
| A question's id in "One found none: M10" and in "3 questions moved: …" | that question's row | fragment, inside a sentence |
| The four paths of "Run it yourself", and a series' gold file | the file in the repository | only when `SITE.repoUrl` is set. Same tab |
| `/about`: "the search is measured against a fixed list of questions" | `/eval` | inside a sentence |
| `/about`: "the code is public" | `#code` | fragment, inside a sentence |
| `/about`: "{provider}’s terms on what it keeps" | the provider's page | external, same tab. The link's words name the destination |
| `/about`: the takedown address | `mailto:` | |
| `/about`: "The repository" | `SITE.repoUrl` | external, same tab |
| Footer links | `/eval`, `/about`, the repository | |

Not links: commits, gold versions, PR numbers ("PR 5d"), question ids in a table or a rank line, the
word "Ashby". External links open in the same tab (nothing here is lost by leaving), so none needs
"opens in a new tab". Job links are the exception (CEO, 2026-12-15, PR 7b): every View ad and Apply
link, on the search results, their copies and the match result, opens in a new tab with
`rel="noopener noreferrer"`, and its accessible name ends "(opens in a new tab)".

**Keyboard.** Tab order is the reading order: skip link, wordmark, header links, then at 1280 px the
seven rows of the list, at 360 px its one folded row. Three things open, all native `<details>`, so
Enter and Space work with no script and the focus stays on the `summary`: the folded list of sections
(under 1180 px), "Show the {m} earlier runs", and a long question. The built focus ring (2 px) applies
to all of them. No shortcut keys: `j`, `e` and `/` belong to the search and match pages and do nothing
here.

**Screen readers.** The strip is `aria-hidden`; its line of words is not. A dash is `aria-hidden` and
followed by its reason in a `.vh` span. A signed change is `aria-hidden` and followed by "3.5 points up
on the run before". Section numbers are `aria-hidden`. Tables are real tables with `scope` on every
header; the runs table's first cell is a row header whose three facts read in order: date, way of
searching, commit. Tags ("Kept", "None found", "Right answer") are text. `lang="en"` is the page's; a
question written in another language is shown as it is, with no `lang` attribute, as Design 10 decided
for ad text.

**Motion.** None beyond the chevron's 140 ms turn, 0 ms under `prefers-reduced-motion`. Nothing is
sticky or fixed.

**Measured** (`measurements.txt`): 0 problems. No horizontal overflow at 320, 360, 640 or 1280 px, with
every `<details>` closed and open; smallest tap target 44 px at 320 and 360 px; lowest text contrast in
the product 6.83:1 light and 7.87:1 dark (6.32 and 7.22 on the mock's own bar and notes); smallest
text 12 px.

---

## 9. Decisions, and what is still open

### Decided in this design

1. **A list of numbers with their counts, and no chart.** Alternative: a line of recall over runs. With
   2 runs it is two dots; the claim is "56 of 57", and a chart cannot say that.
2. **The caution sits directly under the numbers it qualifies**, not in a footnote. Alternative: a
   banner at the top of the page. A banner is read once and forgotten; the notice is in the same glance
   as "98.2%".
3. **Real ads first, as soon as that series exists**; the synthetic series second, with "Higher than
   the numbers on real ads, as expected." Alternative: chronological. The real series is the result.
4. **The headline is the mode the site runs** (hybrid), falling back to vector, then text, and the page
   says which one it is showing and that it is not what the site runs. Alternative: the best number.
   That would be choosing the flattering one.
5. **All three modes are always listed, with dashes for those with no run.** Alternative: list only
   what exists. The dashes say "not measured", which today is two thirds of the truth.
6. **Section 5 is a list of questions, not a table**, and section 3 of `/about` is a list of rows, not
   the spec's table. Alternative: tables that scroll sideways on a phone. The brief rules that out, and
   a question is a sentence.
7. **A series' key includes `k` and `depth`**, beyond the brief's "corpus and gold version".
8. **Ten runs shown, the rest behind a native `<details>`.** Alternative: all fifty. Fifty rows of 60 px
   are 3,000 px of a phone before section 4.
9. **`perQuery` is ids and ranks, joined to the gold file**; the worked example's titles are saved only
   for the synthetic corpus (5.2).
10. **The list of sections is folded on a phone.** Alternative: open, as on the match result. There it
    is the result's summary; here it is navigation, and it pushed the numbers below the first screen.
11. **Dates and commits are shown as saved**, not "3 days ago" or "13 Dec". The page is a log.
12. **The spec's "config" column is the "Search" column.** The vectors label is shown for the latest
    run of each series (the run line) and is in `eval/results.json` for the others. Alternative: a
    column for it; the label is 60 characters.
13. **"Not kept" is drawn as a plain outlined tag**, the same weight as "Kept" minus the fill.
14. **External links open in the same tab.**

### Decided by the CTO in review round 1 (PR #48)

Applied in the mock and in this file. The numbers in brackets are the open points of the first handoff.

1. **"Eval" stays in the header** (was 1). This reverses Design 10, 3.1 ("`/eval` and `/about` go in
   the footer, not here"). Both links fit at 320 px, measured. `/about` stays footer-only.
2. **`/about` says the search sentence goes to Anthropic and to Voyage AI** (was 5). Confirmed against
   the code: the parse sends it to a model, and the query is embedded. Both sentences of 6.3 stay. The
   CTO adds the same sentence to the spec's section 11.
3. **The two unmeasured entries end at "No run in this project yet."** (was 6). Spec Q9 is open with
   Rúben. The longer sentence is kept in 6.2 as the form for a yes.
4. **"Also tried" is words only, with no figure, and names lesson 07** (was 8). The page's first
   paragraph says every saved run is on it; a number with no row behind it would break that. The rule
   is in 3.10, the field `alsoRef` in 5.4, the words in 6.2.
5. **The "Usage counters" and "Your network (IP) address" rows say what the code stores** (review, fix
   1): the time of each model call to the second and that day's scramble of the address are in
   `llm_usage`. The address row keeps the tag "Not kept". Words in 6.3.
6. **The User-Agent sentence has two forms**, decided by `USER_AGENT` through `CRAWLER_NAMES_ABOUT`
   (review, fix 2). Today's form does not say the crawler names this page. 5.5 and 6.3.
7. **The synthetic corpus is "199 job ads at 19 invented companies"**, as on the home page. The count,
   and why `NOTES.md` says 20, are in 5.2.
8. **A replaced gold set** (was 9), for the day it happens and not for PR 12: a series whose gold
   version is not the file's leaves sections 1 and 5 and stays in section 3 under its own heading.
   Until then every series is shown in every section.
9. **`ResultRow.corpus` widens** (was 11). It is typed `"fixture"` today; the page reads rows as
   `{ corpus: string; mode: string }` so that a value it does not know renders (section 7).
10. **While `SITE.repoUrl` is `null`, the page says so in words** (6.3): "The whole project is made
    public when the site launches", "The repository is not open yet.", and in section 1 "the code is
    published when the site launches". No "Source code" link in the footer.
11. **The snapshot series' "Who decided the right answers" paragraph** (was 7) describes pooling from
    three modes' top 20, which is PR 6b's plan and not something that exists. The AI engineer rewrites
    it in PR 6b when the gold set is made; the frontend engineer builds the words of 6.2 as they are.

### Open after this round

Three slots of `SITE`. The page is built with each of them `null` and says what 6.3 says.

1. **The takedown address** (`SITE.takedownEmail`). Rúben decides. Until then the page says "not
   published yet" and PR 13 must not pass.
2. **Who runs the site** (`SITE.runBy`), a name and a link in section 1 of `/about`. Not in the spec; I
   added the slot because an employer deciding whether to write wants to know who reads the mail. The
   CTO takes it to Rúben together with the takedown address. Left `null`, the sentence is not there.
3. **Retention wording and links for Anthropic and Voyage AI** (`SITE.anthropicRetention`,
   `SITE.voyageRetention`; spec Q4). Each slot is one sentence and one link. Recommendation: quote the
   provider's own sentence, dated, rather than paraphrase it.

Not a decision, and still true: **per-question ranks are real for 4 of 30 questions in the mock**. I
could not run the eval here (the shell refuses any command containing the word `eval` followed by a
space). The build's first saved run replaces them; if the real ranks differ in shape from what is drawn
(for example more questions with a late answer), nothing in the design depends on it.

## 10. What to cut first

In this order, if PR 12 has to shrink. Nothing above the line changes what the page claims.

1. The per-kind recall columns in the margin of the runs table (from 1180 px).
2. "And one the search missed" in section 2: the question is already in section 5 with its tag.
3. The "what moved against the run before" sentence in section 5.
4. The grey line naming other modes under a question (`p.others`).
5. The examples ("e.g. M01 …") in the gold table.
6. The numbers of "On this page", then the list itself on a phone.
7. `corpusStats`: the description without counts is still true.

---

Not to cut: the count sentence beside each number; the caution under the numbers; the dashes for modes
with no run; the rank of every right answer for the latest run (spec 3.3); "Not kept" and "Not measured
yet" entries; on `/about`, the six rows, "Not affiliated with or endorsed by Ashby", and the takedown
section.
