# Design 07 handoff: the search UI (Margin, with the wrapping search box)

For the frontend engineer building PR 7. Rúben picked **Margin** from round 3, with **Trace's wrapping
search box**. The mock is `design/07-search/final/index.html` (one file, no build; open it and pick a view
in the bar at the bottom, or use `#home`, `#results`, `#explain`, … in the address). The measured numbers
are in `design/07-search/final/measurements.txt`.

How to read this file: where the mock and this file disagree, **this file wins** (the mock runs on
hand-made data and shows a few things the search result cannot give yet; section 5 lists each one).
Where this file is silent, copy the mock exactly: the CSS in the mock's `<style>` block is the
specification of every size, gap and colour, and every value in it is a token from section 2.
Selectors named below are selectors in the mock, not names the product has to keep.

The idea of the design, in one paragraph, because every detail follows from it: the page has one reading
column (640 px) and, from 1180 px up, a margin (380 px) beside it. **The typeface says who is speaking.**
Serif is the employer's ad, quoted. Sans is this site. Blue monospace is the machine explaining itself:
ranks, scores, timings. Blue is used for nothing else, so no link, button or chip is ever blue. On a
phone the margin folds under each result as one line that opens.

Contents: 0 decisions after review · 1 scope · 2 tokens · 3 components · 4 screens · 5 data contract ·
6 states and copy · 7 accessibility · 8 what to cut first.

---

## 0. Decisions after review (CTO, 2026-12-13)

Added by the CTO when this handoff was merged. **Where this section and the rest of the file disagree,
this section wins.** The rest is the designer's and is unchanged, apart from one corrected row in 5.6.

1. **Wide screens: the frame is centred from 1180 px up.** The mock left-anchors it
   (`margin-inline: 0` in the `min-width: 1180px` rule), which at 1440 and 1920 px puts all the empty
   space on the right. Build it with `margin-inline: auto` at every width. PR 7 shows screenshots at
   1440 and 1920 px as well as 360 and 1280.
2. **Missing fields: PR 5e adds them before PR 7 starts.** The names are fixed:

   | Section 5.7 | Field | Notes |
   |---|---|---|
   | M2 | `R.corpus.jobs` | Jobs in the corpus. "**5 of 199 jobs** pass your filters": the 199 |
   | M4 | `R.corpus.chunks`, `terms.*[].chunks` | "the 1,592 passages" and the word table's "passages" column |
   | M5 | `terms.*[].typed` | The query's own words behind a stem, lower-cased, in the order typed. Name words by `typed` (join several with " / "); the table shows `typed`, not the stem |
   | M3 | `R.counts.jobsNoSalary` | A number only when a salary floor is set and "Include no-salary jobs" is off; otherwise null. 0: leave the sentence and the "(n)" out |
   | M7 | `copies[].publishedAt` | |
   | M8 | `copies[].applyUrl` | Every copy row gets "Apply". PR 7's acceptance line "cards link to `jobUrl` and `applyUrl`" holds for cards with copies too |
   | M1 | `client.corpus()` → `{ jobs, companies, chunks, lastCrawlAt }` | The home page's numbers, from the search service's `GET /v1/corpus`. Cache it on the page for five minutes. Unavailable: the heading without a number and no corpus line, as in 5.7 |

   **Every one of these is optional in the app's schema** (the service and the app deploy separately),
   so the "meanwhile" column of 5.7 is not temporary: it is what the page shows when a field is
   absent. Build both, and test both.
3. **M6, M9 and M13 stay rules in the browser**, as 5.7 specifies them. With `typed` available, M6's
   rule matches on the stems (as written) and M13's excerpt rule is unchanged. PR 7 runs the excerpt
   and underline functions over the pilot database's real passages, read-only, and reports numbers
   (how many excerpts are cut, how many have no underlined word, the longest), never the text.
4. **The search limit is called in PR 7.** Before asking for search by meaning, the page asks the
   limiter for the `search` action. A refusal means the request goes out as `mode: "text"` with the
   paused notice (section 6, state 8). This handoff's words replace "Showing keyword matches only
   right now." in `src/lib/limits/messages.ts`, so the string has one source; update its test.
5. **The address format of section 4 is accepted.** Write the query string by hand so `:`, `;` and `,`
   stay readable (`URLSearchParams` would percent-encode them), and test that an address read back
   gives the same search.
6. **Fonts:** `next/font/google` first, as written. If the build cannot fetch them in CI, switch to
   `next/font/local` with the files and their licence texts committed; say which in the PR.
7. **"View ad"** stays, in place of the spec's "View on Ashby".
8. **The job's facts passage is never quoted as the ad** (added in PR 7's review, round 1). The
   chunker writes one passage per job from its fields (`src/lib/rag/facts.ts`); the serif quote
   promises the ad said it, and the ad did not.
   - A passage is the job's facts when its `section` is `FACTS_SECTION` (imported from
     `src/lib/rag/facts.ts`, not retyped) **and** its text opens with the sentence `factsText` writes
     for this card (`{title} is a job at {company}.`). An ad with its own heading "Facts" is still the ad.
   - The card's quote is never the facts passage. When the best passage is the facts, quote the first
     passage of `matchedChunks` that is not the facts, signed with its own section. When there is none
     (the facts are the only match, or an older service sends no `matchedChunks`), no blockquote; in its
     place one line in the sans face, muted: `Matched on this job’s facts (title, company, location,
     pay), not on a passage of the ad.`
   - The note keeps the real ranks and the real sum. Its `best passage` line reads `job facts, written
     by this site · {n} of {m} matched`. In "Every passage that matched" the facts passage's header is
     `job facts, written by this site` and its text is set in the sans face, not the serif (underlines
     stay).
   - Measured on the pilot (50 bench queries, words only): 89 of 975 cards had the facts as their best
     passage; 69 of those had another matched passage from the ad, 20 did not.

Carried to PR 7 as unverified: Firefox and Safari, a screen reader, a larger default font size, and
the excerpt rule on real ad text (item 3).

---

## 1. What to build in PR 7, and what not

### In PR 7

| | |
|---|---|
| Routes | `/` (home) and `/search` (results and every state of section 6) |
| Search | The wrapping search box; one request per search; no model call anywhere |
| Filters | Chips set by hand, the "+ Filter" editor, "Clear", the two "include" toggles |
| Results | One card per job, copies collapsed, the machine's note on each card |
| Explain | "How this search ran" (the panel of spec §20.5, without the model's part) and the per-card "Why nth" |
| States | Loading, no results (three kinds), search by meaning unavailable (six reasons), paused by the search limit, search unavailable, invalid input, common words dropped, dropped words searched anyway, copies collapsed, ignored filter values |
| Themes | Light and dark, chosen by `prefers-color-scheme` only. The mock's Auto / Light / Dark switch is mock chrome; the product has no theme switch |
| Keyboard | Everything by Tab, Enter and Space; plus `/`, and `j` `k` `e` on a focused result |

### Shown in the mock, not in PR 7

| Mock view | Built in | What PR 7 does about it |
|---|---|---|
| `parsed` ("Results: sentence read by the model") | PR 9 | Nothing. PR 7's panel has no "How your sentence was read" and no "What the model returned"; the mock's default views already show PR 7's version |
| `match`, `match-result`, `match-used-up` | PR 10 and 15b | Nothing. No "Match my CV" link in the header and no "Or paste your CV…" link on the home page until those PRs |
| Links to `/eval`, `/about`, "Source" | PR 12 (pages), PR 13 (public repo) | A link ships in the PR that ships its target. PR 7's header is the wordmark alone and its footer is the disclaimer line alone |

The mock marks these views with a dashed strip, "Mock note: This screen is built in PR 9, not in PR 7."
The strip (`.scope`), the bar at the bottom (`.mockbar`) and the toast (`.toast`, "Mock: …") are mock
chrome. Do not build them.

### Not in PR 7 and not in the mock

Pagination (the search has no offset; section 5, M12), a company filter control (the search accepts
company slugs, and a URL may carry one, but there is no control for it), saved searches, "compare modes"
(spec §20.5, after launch), any analytics.

### The rule for untrusted text

Ad text and model output are untrusted. **Every string that comes from the search result, from the
address bar or (PR 9) from the parse is rendered as a React text node.** No `dangerouslySetInnerHTML`,
no markdown rendering, no turning URLs in text into links, anywhere in these screens. Concretely:

- Card: `title`, `company.name`, `location`, `salary.published`, `bestChunk.section`, `bestChunk.text`,
  every `copies[].location`.
- The note and the panel: every `matchedChunks[].text` and `.section`, every `terms.*.word`,
  every entry of `filtersDropped`, and the filters JSON (print with `JSON.stringify(filters, null, 2)`
  inside `<pre>` as a text node).
- PR 9: `semanticQuery`, `keywords`, `notFilterable`, `dropped`, `message`, and the filters it returns.
- Marked words (`<mark>`) are built by splitting the text into an array of strings and `<mark>` elements
  (section 5, M6). Never by building an HTML string.
- `jobUrl`, `applyUrl` and `copies[].jobUrl` go into `href` only after a check that they parse as a URL
  with the `https:` scheme; otherwise the link is not rendered. Links out carry
  `rel="noopener noreferrer"` and open in the same tab.
- The query in the search box is the textarea's value, never markup.

The test the plan asks for (`<script>` in a filter value renders as text) should also put
`<img src=x onerror=alert(1)>` in a chunk's `text` and `section`, and a `javascript:` URL in `jobUrl`.

---

## 2. Tokens

Paste this block as it is. The mock's `:root` holds the same 54 tokens (`final/index.html`, lines 18 to 115);
only the three font tokens differ, because the mock names the families directly.

```css
:root {
  /* colour, light */
  --c-bg: #FFFFFF;          /* page */
  --c-surface: #F5F6F8;     /* hover fill of chips and outline buttons; disabled button */
  --c-tint: #EEF2FF;        /* the "How this search ran" panel, nothing else */
  --c-ink: #111318;         /* text; solid button; selected switch; rules that mean "results start here" */
  --c-ink-hover: #2B2F38;   /* solid button, hover */
  --c-muted: #555B66;       /* secondary text */
  --c-line: #E1E4E9;        /* hairlines between results and rows; pressed chip fill */
  --c-control: #7B8491;     /* borders of controls: field, chips, checkbox, tags, outline buttons */
  --c-machine: #1F45D8;     /* the machine's voice: mono notes, ranks, bars, marks under matched words */
  --c-focus: #1F45D8;       /* focus ring */
  --c-on-ink: #FFFFFF;      /* text on --c-ink */
  --c-skeleton: #E7E9ED;    /* loading bars */

  /* type */
  --font-sans: var(--font-schibsted), ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;
  --font-serif: var(--font-newsreader), Charter, 'Bitstream Charter', 'Sitka Text', Cambria, Georgia, serif;
  --font-mono: var(--font-plex-mono), ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --text-note: 12px;
  --text-sm: 13px;
  --text-base: 15px;
  --text-input: 16px;       /* never below 16: iOS zooms the page on focus under that */
  --text-quote: 17px;
  --text-title: 20px;
  --text-title-wide: 22px;
  --text-h1: 28px;
  --text-display-narrow: 30px;
  --text-display: 44px;
  --leading-tight: 1.15;
  --leading: 1.5;
  --leading-field: 1.4;
  --track-tight: -0.02em;
  --track-display: -0.03em;

  /* space: the only gaps and paddings in use */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 24px;
  --space-6: 32px;
  --space-7: 48px;
  --space-8: 72px;

  /* shape */
  --radius-sm: 4px;         /* chips, tags, checkbox, key caps, focus ring, notice */
  --radius: 8px;            /* search box, buttons, filter editor, panel, home example card */
  --rule: 1px;
  --rule-strong: 3px;       /* left edge of a notice */

  /* sizes */
  --tap: 44px;              /* smallest target */
  --chip-h: 32px;           /* a chip's visible face, inside its 44 px target */
  --field-h: 48px;          /* the search box at one line, and the Search button */
  --field-lines: 5;         /* the search box grows to this many lines, then scrolls inside */

  /* layout */
  --col-main: 640px;
  --col-margin: 380px;
  --col-pos: 40px;          /* the column the result number hangs in, from 1180 px */
  --gutter: 40px;
  --pad: 16px;

  /* motion */
  --dur-fast: 90ms;
  --dur: 140ms;
  --ease: cubic-bezier(0.2, 0, 0, 1);
}
@media (min-width: 1180px) { :root { --pad: 56px; } }
@media (min-width: 1280px) { :root { --pad: 72px; } }

@media (prefers-color-scheme: dark) {
  :root {
    --c-bg: #121317;
    --c-surface: #1A1C22;
    --c-tint: #181D30;
    --c-ink: #ECEDF0;
    --c-ink-hover: #FFFFFF;
    --c-muted: #A3A9B5;
    --c-line: #2A2D35;
    --c-control: #767E8C;
    --c-machine: #9DB4FF;
    --c-focus: #9DB4FF;
    --c-on-ink: #121317;
    --c-skeleton: #22252C;
  }
}
html { color-scheme: light dark; }
```

There are **no shadows**. Nothing floats: a surface is told apart by a border or by `--c-tint`.
There is **no red, green or amber**. An error is ink, a thicker border and words.

### Fonts: how they load

Three families, self-hosted by `next/font` at build time. The browser makes no request to Google or to
any third party. In `src/app/layout.tsx`:

```ts
import { IBM_Plex_Mono, Newsreader, Schibsted_Grotesk } from "next/font/google";

const sans = Schibsted_Grotesk({ subsets: ["latin"], display: "swap", variable: "--font-schibsted" });
const serif = Newsreader({ subsets: ["latin"], display: "swap", axes: ["opsz"], variable: "--font-newsreader" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], display: "swap", variable: "--font-plex-mono" });

// <html lang="en" className={`${sans.variable} ${serif.variable} ${mono.variable}`}>
```

- Schibsted Grotesk and Newsreader are variable fonts: give no `weight`. Newsreader needs its optical-size
  axis (`opsz`), which is what keeps the 17 px quote from looking thin. No italics are used.
- `next/font/google` downloads the files during `next build` and serves them from the app's own origin.
  If the build machine cannot reach Google (or Next 16.5.1 rejects an option above; **not verified here**,
  this worktree has no `node_modules`), switch to `next/font/local` with the same three families' `.woff2`
  files committed under `src/app/fonts/` with their OFL licence texts. Same variables, nothing else changes.
- The mock itself loads the fonts from Google Fonts with a `<link>`. That is the mock only.
- Fallbacks are in the token block. `next/font` adds size-adjusted fallback faces, so the swap does not
  move the layout.
- Three characters fall outside the `latin` subset and come from the fallback font: `≈`, `≥` and `→`.
  Accepted; they are in sans or mono text where the fallback is close.

### Type styles

| Style | Family | Size / line height | Weight | Tracking | Where |
|---|---|---|---|---|---|
| Display | sans | 30 px / 1.12; 44 px from 1180 px | 600 | −0.03em | Home `h1` |
| Page heading | sans | 28 px / 1.15 | 600 | −0.02em | Empty-state and unavailable headings |
| Job title | sans | 20 px / 1.3; 22 px from 1180 px | 600 | −0.02em | `.title` |
| Body | sans | 15 px / 1.5 | 400 | 0 | Default; count line, facts line, links (600) |
| Field | sans | 16 px / 1.4 | 400 | 0 | Search box, editor inputs |
| Small | sans | 13 px / 1.5 | 400, 500 on controls | 0 | Chips (500), check labels (500), notice text, panel text, cite line, footer |
| Tag | sans | 12 px / 1 | 600 | 0 | Workplace tag |
| Quote | serif | 17 px / 1.5 | 400 | 0 | The passage on a card |
| Passage | serif | 15 px / 1.45 | 400 | 0 | "Every passage that matched" |
| Machine | mono | 12 px / 1.55 | 400; 500 on its buttons; 600 on `h4` | 0 | Every blue note; the JSON, word and timing tables (ink, not blue) |
| Result number | mono | 13 px / 26 px (28 px from 1180 px) | 600 | 0 | `.pos` |
| Wordmark | mono | 16 px / 1 | 600 | −0.01em | `jobs-rag`, the hyphen in `--c-machine` |
| Key cap | mono | 12 px / 1 | 500 | 0 | `/`, `j`, `k`, `e` |

Bold inside a notice (`.notice strong`) is 700 at 15 px. Sizes are px (see section 7 on zoom).

### Breakpoints

| From | What changes |
|---|---|
| 0 | One column. `--pad` 16 px. Search button shows the icon only (48 px wide). Notes folded under each result |
| 600 px | Search button shows "Search". The column stops growing at 640 px and is centred (`.frame` max-width `640px + 2 × --pad`, `margin-inline: auto`) |
| 1180 px | The margin appears: grid `640px 380px` with a 40 px gutter, **left-anchored** (`margin-inline: 0`, max-width `2 × --pad + 1060px`). `--pad` 56 px. Notes move into the margin and are always open. Result numbers hang 40 px left of the column. The `/` key cap shows in the search box, the keys hint under the results. The panel has three columns |
| 1280 px | `--pad` 72 px. Nothing else |

### Motion

| What | Property | Duration and easing |
|---|---|---|
| Hover on buttons and chips | `background`, `color` | `--dur-fast` `--ease` |
| Home example row, hover | `padding-left` 0 → 8 px | `--dur-fast` `--ease` |
| Chevron turning when a section opens | `rotate` 45° → 225° | `--dur` `--ease` |
| Filter editor, panel, "all matched passages" appearing | `@keyframes rise`: from `opacity: 0; translate: 0 -4px` | `--dur` `--ease` |
| `j` / `k` bringing a result into view | `scrollIntoView({ block: "nearest", behavior: "smooth" })` | browser |
| Pressing a button | `translate: 0 1px` | none (a state, not a transition) |

Nothing else moves. No skeleton shimmer, no spinner. Under `prefers-reduced-motion: reduce`, every
transition and animation has duration 0 and `j` / `k` scroll with `behavior: "auto"`:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: 0s !important; animation-duration: 0s !important; scroll-behavior: auto !important; }
}
```

Measured: longest transition 140 ms; 0 ms under reduced motion.

---

## 3. Components

Selectors are in `design/07-search/final/index.html`. "Focus" always means `:focus-visible`: a 2 px
`--c-focus` outline, 2 px offset, radius 4 px, on every focusable element (the global rule on line 125);
exceptions are stated. Every control is at least 44 × 44 px below 1180 px. States a component does not
have are left out.

### 3.1 Search box: `form.search`

Markup: `form.search[role=search]` › `label.search-field` (holding a visually hidden "Describe the job
you want", `textarea#q`, and `kbd.key`) + `button.btn.btn-solid[type=submit][aria-label="Search"]`.
After the form, when invalid: `p.field-error#q-error[role=alert]`.

The textarea: `rows="1" maxlength="2000" name="q" placeholder="Describe the job you want"
autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"`.

| State | What it looks like |
|---|---|
| Default | 48 px tall at one line: 1 px `--c-control` border, radius 8 px, `--c-bg`. Padding left 16 px, right 12 px. Text 16 px / 1.4. Placeholder in `--c-muted` |
| Growing | The textarea is as tall as its text (`field-sizing: content`). Each line adds 22.4 px: 48, 70, 93, 115, 138 px for 1 to 5 lines. The label, not the textarea, carries the padding, so the box is always a whole number of lines. Past 5 lines the text scrolls inside the textarea |
| Hover | No change (the cursor is `text` over the whole box) |
| Focus | The ring goes on the **label** (`.search-field:focus-within`), not the textarea, so it follows the box's rounded corners. The textarea has `outline: 0` |
| Invalid | `data-invalid` on the label: border 2 px `--c-ink`, padding reduced by 1 px so nothing moves. `aria-invalid="true"` and `aria-describedby="q-error"` on the textarea. Under the form, `.field-error`: an ink disc with "!" and the message at 13 px / 500 |
| Loading | The box keeps the query and stays editable; a new submit replaces the running search |
| Search button | Solid: `--c-ink` on `--c-on-ink`, radius 8 px. Below 600 px: icon only, 48 px wide, stretched to the box's height (`align-self: stretch`). From 600 px: icon and "Search", padding 0 16 px. Hover `--c-ink-hover`. Active `translate: 0 1px`. Never disabled |
| Key cap | `kbd.key` "/", `aria-hidden`, shown from 1180 px only, at the top right of the box |

Behaviour:

- **Enter submits, with or without Shift.** The box wraps but never holds a line break: on `input`,
  replace `/[\r\n]+/g` with a space (this is what a paste goes through).
- Submit trims and collapses whitespace. **Empty is never sent**: set the invalid state, keep the focus in
  the box (section 6, state 14).
- Browsers without `field-sizing: content` (Firefox and older Safari at the time of writing) need the
  height set from script. After every input, on resize and once fonts are ready:
  `if (!CSS.supports("field-sizing", "content")) { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; }`.
  The `max-height` still caps it. Measured in a Chromium simulation: 48 / 71 / 138 px against 48 / 70 / 138
  native.
- `/` anywhere outside a field focuses the box and selects its text. Escape inside the box blurs it.
- After a search the focus stays in the box; the count line (3.5) announces the result.

Measured in Margin's layout (first job title's distance from the top):

| Width | 24 characters, 4 chips | 54 characters, 4 chips | 120 characters, 6 chips |
|---|---|---|---|
| 360 px | 1 line, box 48 px, title at 304 px | 2 lines, 70 px, 326 px | 5 lines, 138 px, 393 px |
| 390 px | 1 line, 48 px, 304 px | 2 lines, 70 px, 326 px | 4 lines, 115 px, 371 px |
| 768 px | 1 line, 48 px, 260 px | 1 line, 48 px, 260 px | 2 lines, 70 px, 282 px |

### 3.2 Filter chips: `.chips`

`div.chips[role=group][aria-label="Filters. Switch one off to see what it removed."]` holding, in this
order: one `button.chip` per filter value, `button.chip.chip-add`, and "Clear" (`button.link`) when at
least one chip is on.

A chip is a 44 px target (`button.chip`, padding 0 3 px) around a 32 px face (the inner `span`: 1 px
`--c-control` border, radius 4 px, 13 px / 500, a 7 px dot before the label). The row has `margin: 8px -3px 0`
so the faces line up with the column and sit 6 px apart.

| State | Face |
|---|---|
| On (`aria-pressed="true"`) | Solid border, ink text, filled ink dot, `--c-bg` |
| Off (`aria-pressed="false"`) | Dashed border, `--c-muted` text struck through, hollow dot. **The chip stays in its place**, so the visitor can switch it back and see what it removed |
| Hover | Face `--c-surface` |
| Active | Face `--c-line` |
| Focus | Ring on the button (the 44 px box) |
| Loading | Chips stay as they are and stay usable |

- One chip per value: two regions are two chips. Order: workplace, country, region, salary, function,
  seniority, posted, employment type, company.
- Labels (never the raw enum):

  | Filter | `aria-label` prefix | Label |
  |---|---|---|
  | `workplace` | Workplace | `remote` Remote · `hybrid` Hybrid · `onsite` On-site |
  | `countries` | Country | `COUNTRY_NAMES[code]` (`src/lib/normalise/countries.ts`) |
  | `regions` | Region | As stored: EU, Europe, EMEA, UK, US, Americas, APAC, Worldwide |
  | `salaryMinEur` | Salary | `€100k+` (`salaryMinEur / 1000`; a value that is not a round thousand prints in full, `€99,500+`) |
  | `functions` | Function | Capitalised; `data` is "Data and ML" |
  | `seniority` | Seniority | Capitalised: Intern, Junior, Mid, Senior, Staff, Principal, Lead, Manager, Director, Executive |
  | `postedWithinDays` | Posted | `Last 30 days` |
  | `employmentTypes` | Employment type | `FullTime` Full-time · `PartTime` Part-time · `Contract` Contract · `Intern` Internship · `Temporary` Temporary |
  | `companies` | Company | The slug (section 5, M10) |

- `aria-label` is `"{prefix}: {label}"` ("Workplace: Remote"); `aria-pressed` says on or off.
- Click, Enter or Space toggles. Toggling searches again and keeps the focus on the chip.
- **On chips are the URL; off chips are client state.** The address carries only the filters that are on
  (section 4, "The address"). An off chip lives in component state until the visitor submits a new query
  or reloads; then it is gone.
- "Clear" (`button.link`, 13 px / 500, underlined) switches every chip off (they stay, struck through).
  It is not shown when no chip is on.

### 3.3 "+ Filter" and the filter editor: `.chip-add`, `.editor`

`button.chip.chip-add[aria-expanded][aria-controls="editor"]`, label "Filter", with a mono "+" before it
(a "−" when open). Closed: dashed border, ink text. Open: solid `--c-ink` border, `--c-surface`. It is a
disclosure, not a dialog: the editor opens in place under the chips and pushes the page down. The focus
stays on the button. DOM order: chips, "+ Filter", "Clear", then the editor.

`div.editor#editor[role=group][aria-label="Add or change filters"]`: 1 px `--c-control` border, radius
8 px, padding 8 px 16 px 16 px, max-width 640 px, enters with `rise`. One `fieldset` per filter, each
with a `legend` (13 px / 600) and a 1 px `--c-line` rule under it:

| Legend | Controls |
|---|---|
| Workplace | Switches: Remote, Hybrid, On-site. Then the check "Include jobs that state no workplace" (`includeUnknownWorkplace`) |
| Region | Switches: EU, Europe, EMEA, UK, US, Americas, APAC, Worldwide. Then a row: label "Or a country", a `select` whose first option is "Add a country…" and whose options are every `COUNTRY_NAMES` entry by name; choosing one adds that country chip and resets the select |
| Salary | A row, as a small form: label "At least €", a text input (`inputmode="numeric" pattern="[0-9]*" maxlength="4"`, 72 px wide, mono 16 px, placeholder "100", `aria-describedby` pointing at the unit), the unit "k a year", an outline button "Set", and "Remove" (`button.link`) when a floor is set. Enter in the input submits. The value is thousands of euros a year: 100 sets `salaryMinEur` to 100000. Then the check "Include jobs with no published salary" (`includeNoSalary`) |
| Seniority | Ten switches, in the order of 3.2 |
| Function | Fourteen switches, in the order of `FUNCTIONS` |
| Posted | Switches: Last 7 days, Last 30 days, Last 90 days. One at a time: pressing another replaces it, pressing the pressed one clears it |
| Employment type | Switches: Full-time, Part-time, Contract, Internship, Temporary |

Footer row: "Each switch searches again. No model is called." (13 px, `--c-muted`) and an outline button
"Done".

| Switch (`button.chip.opt[aria-pressed]`) | Face |
|---|---|
| Not pressed | Solid 1 px `--c-control` border, ink text, no dot, at least 38 px wide, label centred |
| Pressed | `--c-ink` fill and border, `--c-on-ink` text |
| Hover | `--c-surface` (not pressed) |
| Focus | Ring on the 44 px button |

- Every switch searches again at once and keeps the focus where it is; the chip row above updates.
- Pressing a switch whose chip is off switches the chip back on.
- **Escape** with the focus inside the editor closes it and returns the focus to "+ Filter". "Done" does
  the same.
- Inputs and the select: 44 px tall, 1 px `--c-control` border, radius 4 px, 16 px text.
- On a 360 px phone the editor is about 840 px tall. It is not a sheet and has no inner scroll.

### 3.4 Check toggle: `.check`

`button.check[type=button][aria-pressed]`: an 18 px box (1 px `--c-control`, radius 4 px) and a label at
13 px / 500. Pressed: the box is `--c-ink` with a check mark drawn in CSS. 44 px tall. Used for
"Include no-salary jobs" and "Include no-workplace jobs" under the count line, and for the two long
forms in the editor. Toggling searches again and keeps the focus.

### 3.5 Count line and its tools: `.count`, `.count-tools`

`p.count[aria-live="polite"]`, 15 px; the number phrase is `strong` at 600. The words are in section 6.
Under it `div.count-tools` (a wrapping row, 24 px column gap, space between):

- "Include no-salary jobs" (3.4): shown whenever a salary floor is on.
- "Include no-workplace jobs" (3.4): shown only when a workplace filter is on **and** the toggle is on
  (it is switched on in the editor; here it can be switched off).
- "How it ran" (`button.hood-btn`, mono 12 px / 500, `--c-machine`, underlined, with a chevron;
  `aria-expanded`, `aria-controls="hood"`, `aria-label="How this search ran"`): below 1180 px only. From
  1180 px the same button lives in the search's margin note (3.7).

### 3.6 Notice: `.notice`

`div.notice[role=status]`: 1 px `--c-control` border with a 3 px left edge, radius 4 px, padding
12 px 16 px, 13 px text, max-width 640 px. A `strong` heading on its own line (15 px), one sentence, a
reason line in the machine's voice (`span.why.machine`), and where it helps a "Try again" link
(`button.link`). Used for "search by meaning unavailable" and "paused" (section 6). No icon, no colour.

A one-line remark that needs no box is a **machine line**: `p.teach.machine` (mono 12 px / 1.55,
`--c-machine`, max-width 640 px, 12 px above the first, 8 px between). Used for the dropped-words,
searched-anyway, copies and ignored-values lines.

### 3.7 The search's margin note: `.searchnote`

`aside.searchnote.machine[aria-label="How this search ran, in short"]`, from 1180 px only, in the margin
beside the search box: a 1 px `--c-machine` left rule, 16 px padding, two or three mono lines and the
"How this search ran" button (`.hood-btn`, 44 px tall). Below 1180 px it is `display: none` and its
content is reachable through "How it ran" and the panel.

### 3.8 "How this search ran" panel: `section.hood`

`section.hood#hood[aria-label="How this search ran"]`, rendered between the header block and the results
when open. `--c-tint`, radius 8 px, padding 24 px 16 px (24 px all round from 1180 px), enters with
`rise`. One column below 1180 px, three equal columns from 1180 px, 32 px gap. Headings are `h3`,
13 px / 600 sans, 24 px above each one that is not first.

| Column | Content (PR 7) |
|---|---|
| 1 | **The word search**: `table.kw` (mono 12 px; header cells `--c-muted` 500; rows divided by 1 px `--c-line`; numbers right-aligned): word, passages, share, and a last column with a visually hidden header "kept or dropped". A dropped row is `--c-muted` with the word struck through. Then one muted paragraph |
| 2 | **The filters this search ran with**: `pre.json` (mono 12 px / 1.6, ink, `white-space: pre-wrap; overflow-wrap: anywhere`) and one muted paragraph |
| 3 | **How two lists become one**: one paragraph. **Where the time went**: `div.times`, a three-column grid (stage, bar, ms) with a muted sans explanation under each stage, a total row with a 1 px `--c-control` rule above, and one muted paragraph. Bars are 6 px tall, `--c-machine`, width `ms ÷ largest ms`, at least 2 px |

Opened and closed by either "How this search ran" button; the focus stays on the button; the panel has
no focusable content. Closed by default. Its state is client state, not in the address.

### 3.9 Result list and card: `ol.results`, `li.card`

`ol.results[aria-label="Results, best first"]`: a 1 px **ink** rule on top (the one strong line on the
page: results start here), 16 px above it. From 1180 px it has `margin-left: -40px` so the numbers hang
in the page padding.

`li.card[tabindex=0][aria-label="1st: {title}, {company}"]`: a grid. Below 1180 px `22px 1fr` with an
8 px gap, padding 16 px 0 12 px; from 1180 px `40px 640px 380px`, padding 24 px 0. A 1 px `--c-line`
rule under each card. `scroll-margin: 80px 0`.

| Part | Selector | Spec |
|---|---|---|
| Number | `span.pos[aria-hidden]` | Mono 13 px / 600, `--c-machine`. The position, 1-based |
| Title | `h2.title` | The job's title |
| Facts, line 1 | `p.facts` | **Company** (ink, 600) · location, then the workplace tag. `--c-muted`, 15 px. Separators are a middle dot in `--c-control` with 6 px each side |
| Workplace tag | `span.tag` | 12 px / 600, 1 px `--c-control` border, radius 4 px, padding 3 px 6 px. When unknown: `.tag-none`, dashed, `--c-muted`, 500, "Workplace not stated" |
| Facts, line 2 | `p.facts` | Pay as published (`.pay`, ink, 500), the euro line when it applies (muted), · the age |
| Quote | `blockquote.quote` | Serif 17 px / 1.5, 16 px left padding, 1 px `--c-control` left rule, 12 px above. Matched words are `mark`: no background, a 2 px `--c-machine` underline, 3 px offset. Under it `cite`: sans 13 px, `--c-muted`, not italic |
| Copies | `div.copies` | Only when the card has more than one copy: a `button.link[aria-expanded][aria-controls]` with a chevron; it opens `ul.copies-list`, rows of location and "View ad", divided by 1 px `--c-line` |
| Actions | `p.acts` | "View ad" and "Apply": `a.link` (15 px / 600, underlined 1 px, 4 px offset, a 10 px arrow-out icon), 24 px apart, 44 px tall. Hover: underline 2 px. A card with copies has no actions row: its links are the rows of the copies list |
| Note | `aside.note` | 3.10 |

| State | |
|---|---|
| Default | As above |
| Selected (`data-selected`) | A 2 px × 26 px `--c-machine` bar left of the number (8 px left of the grid; 12 px and 28 px tall from 1180 px). The first card is selected on load; a card becomes selected when it or anything in it takes the focus |
| Focus | Ring on the whole card, offset 4 px |
| Open (`data-open`) | The note's detail is shown (3.10) |
| Hover | None: a card is not a link. Its links and buttons have their own hover |

Keyboard, **only while a card or something inside it has the focus** (WCAG 2.1.4): `j` or ↓ next card,
`k` or ↑ previous (the arrows only when the card itself has the focus, so they keep working inside
controls); `e`, or Enter on the card itself, opens and closes its note. Moving selects, focuses and
scrolls the card into view. Tab walks card → its links → its note button → next card. None of these
keys act while typing in a field or with Ctrl, Alt or Meta held.

From 1180 px a hint sits under the list (`p.keys[aria-hidden]`, 13 px, `--c-muted`, key caps):
"`/` search · on a result: `j` `k` next, previous · `e` explain".

### 3.10 The machine's note on a result: `aside.note`

`aside.note[aria-label="Why this ranked 1st"]`, all in the machine's voice (mono 12 px, `--c-machine`;
values in ink).

- **Lines** (`dl.note-lines`, a two-column grid): "by meaning" with a dot mark, "by words" with a diamond
  mark (the marks are drawn in CSS: `.mk`, `.mk-dia`, hollow `.mk-none`; never glyphs), each with a
  **lane** under its value (`span.lane[aria-hidden]`: a 1 px `--c-control` line with one 8 px mark at
  `log(rank) ÷ log(200)` of its width, a dot for meaning and a diamond for words; no mark when there is
  no rank). Then the sum row (`dd.sum`, `--c-machine`, a 1 px `--c-machine` rule above and below, its
  `dt` "Score" visually hidden). Then "best passage".
- **Button** (`button.note-sum[aria-expanded][aria-controls]`), which opens **the detail**
  (`div.note-more`, enters with `rise`): `h4` "Filters it passed, and by what" with `dl.checks` (only
  when filters are on), `h4` "Every passage that matched" with one `div.passage` per matched passage
  (a header row: the section in quotes, " · best" on the first in 600, and at the right both ranks and
  the score; then the passage in serif 15 px with its marks), and a closing line about fusion.

| | Below 1180 px | From 1180 px |
|---|---|---|
| Where | Under the card's body, in its column | In the margin, a 1 px `--c-machine` left rule, 16 px padding, top-aligned with the title |
| Closed | Only the button, 44 px tall, full width: at the left "● meaning #1 · ◆ words #1" (in words-only mode just "◆ words #1"; "◇ words: none" when there is no word rank), then "Why 1st", a chevron at the right | The lines are always shown. The button reads "All 3 matched passages" with a chevron and is 28 px tall (44 px when `pointer: coarse`) |
| Open | The lines, then the detail | The detail, under the lines |

Opening changes nothing but `aria-expanded`, `hidden` and `data-open`: no re-render, so focus and scroll
stay put.

### 3.11 Empty state: `section.results.empty`

`section.results.empty[aria-label="No results"]`: the ink rule, then 32 px padding, an `h2` in the page
heading style, one paragraph (15 px), and `div.ways`: outline buttons (`.btn.btn-line`: 44 px tall, 1 px
`--c-control` border, radius 8 px, 15 px / 600; hover `--c-surface`), 8 px apart, wrapping. Each button
performs what it says and keeps the focus. Words in section 6.

### 3.12 Search unavailable: `section.results.down`

`section.results.down[role=alert]`: the same shape as the empty state: `h2`, one paragraph, one outline
button "Try again". The chips, count line, notes and panel are not rendered; the search box is.

### 3.13 Loading: `p.stages`, `.skel`

The search box and chips stay. In place of the count line: `p.stages[role=status]` (**Searching the
jobs** in 600, then "then ranking them" in `--c-muted`). In place of the list: the ink rule and three
`div.skel` blocks, each four bars (`--c-skeleton`, radius 4 px: 22 px tall at 62% width, then 14 px tall
at 48%, 96% and 80%), `aria-hidden`. `main` has `aria-busy="true"`. Nothing animates.

### 3.14 Home: `main.hero`

| Part | Selector | Spec |
|---|---|---|
| Heading | `h1` | Display style, max-width 17ch. The second clause is an `em` in `--c-machine`, not italic. This and the wordmark's hyphen are the only blue text that is not a machine note |
| Search box | 3.1 | 24 px under the heading, empty, same component and same behaviour |
| Examples | `div.examples` | `h2` "Try one" (13 px / 500, `--c-muted`), then one row per example: a full-width button (in the product a link, since it navigates), 44 px or taller, a 1 px `--c-line` rule under it, the query at 15 px on the left and a mono 12 px `--c-machine` hint with an arrow on the right. Hover: 8 px left padding |
| Corpus line | `p.corpus` | 13 px, `--c-muted` |
| Example card | `div.specimen[role=group][aria-label="An example of a result and its note"]` | 1 px `--c-line` border, radius 8 px, 16 px padding: `h2` "Every result carries a note like this one" (13 px / 500, `--c-muted`), a title at 17 px, a quote at 16 px, and the note's lines. Under the column below 1180 px (32 px above), in the margin from 1180 px. **Static, synthetic content**: copy the mock's text. It is an illustration, not a live result, and has no links |

Padding above the heading: 32 px; 72 px from 1180 px.

### 3.15 Header, footer, links, buttons

| Component | Selector | Spec |
|---|---|---|
| Skip link | `a.skip` | First in the body: "Skip to content", to `#main`. Off screen until focused, then at the top left: ink fill, `--c-on-ink`, radius 8 px, 44 px tall |
| Header | `header.frame.top` | 52 px tall, the wordmark at the left (`a.wordmark[aria-label="jobs-rag, home"]`, to `/`), `nav.nav[aria-label="Site"]` at the right (13 px / 500, underlined, 24 px apart; `aria-current="page"` on the current one). In PR 7 the nav has no links (section 1) |
| Footer | `footer.frame` › `div.foot` | 48 px above, a 1 px `--c-line` rule, 13 px `--c-muted`: "Jobs come from public job boards hosted on Ashby. Not affiliated with or endorsed by Ashby." Links at the right as they come to exist |
| Text link | `.link` | 15 px / 600, underlined (1 px, 4 px offset), 44 px tall. Hover: 2 px underline. Ink, never blue |
| Solid button | `.btn.btn-solid` | The Search button only, in PR 7 |
| Outline button | `.btn.btn-line` | "Set", "Done", "Try again" in the unavailable state, the empty state's ways out |
| Icons | inline SVG, `aria-hidden`, `stroke="currentColor"` | Copy the constants `icon`, `arrowOut` and `arrowOn` from the mock's second script block: search (16 px), arrow-out (10 px, after "View ad" and "Apply"), arrow-on (12 px, home examples). The chevron (`.chev`) and the check mark are CSS borders |

---

## 4. Screens

**Nothing is sticky or fixed on any screen**, at any width (measured: none). The whole page scrolls as
one document. The only inner scroll is the search box past five lines. The header is not pinned: the
first job title is already at 304 px on a 360 px phone, and a pinned bar would take that back.

Every screen is: skip link, `header`, `main#main`, `footer`. `main` and the header share one frame
(`.frame`, section 2, breakpoints).

### The address

| | |
|---|---|
| Home | `/` |
| Results | `/search?q=<query>&f=<filters>` |
| `q` | The query, as typed, trimmed, whitespace collapsed |
| `f` | The filters that are **on**, as `key:value[,value]` pairs joined by `;`, in this fixed order of keys, so one search has one address: `wp` workplace · `wpu` (`1` = include unknown workplace) · `c` countries · `reg` regions · `pay` salary floor in whole euros · `payu` (`1` = include no-salary jobs) · `fn` functions · `sen` seniority · `days` posted within · `emp` employment types · `co` company slugs. Values are the search's own enum values. No `f` when no filter is on |
| Example | `/search?q=backend+engineer%2C+Python&f=wp:remote;reg:EU;pay:100000;fn:engineering` |
| History | Submitting a query pushes an entry. Switching a chip, a switch or a toggle **replaces** the entry, so Back returns to the previous query, not through every chip |
| Not in the address | Off chips, the open panel, open notes, the open editor |
| Bad input | Values the search does not know are sent as they are; the search drops them and reports them (`filtersDropped`; section 6, state 13). A key this list does not have is ignored |

### 4.1 Home (`#home`)

| | Below 1180 px | From 1180 px |
|---|---|---|
| Layout | One column: heading, search box, "Try one" and its four rows, corpus line, then the example card | Two columns (640 px, 380 px): the left as before, the example card in the margin, top-aligned with the heading |
| Scrolls | The page | The page (fits in 800 px of height) |

Screen-reader order: skip link · wordmark · heading (h1) · search (label "Describe the job you want",
the box, "Search") · "Try one" (h2) and four links, each read as its query and its hint · corpus line ·
the example group (h2, title, quote, note) · footer.

The four examples and their hints (they work on the fixture corpus; the launch set is chosen against the
real corpus later and is not PR 7's job):

| Query | Hint | Goes to |
|---|---|---|
| backend engineer, Python | with 4 filters | `/search?q=backend+engineer%2C+Python&f=wp:remote;reg:EU;pay:100000;fn:engineering` |
| making video games accessible to blind players | by meaning | `/search?q=…` |
| OCaml | exact word | `/search?q=OCaml` |
| delivery driver, cargo bike | copies collapse | `/search?q=…` |

### 4.2 Results (`#results`, `#results-meaning`, `#results-copies`, `#stress`)

| | Below 1180 px | From 1180 px |
|---|---|---|
| Header block | Search box (button icon-only under 600 px), chips (wrap to more rows), count line, tools row with "How it ran" at the right, then any notice and machine lines | The same in the left column, without "How it ran"; the search's margin note beside it |
| Results | Cards in one column, each with its note folded under it as one 44 px row | Number, body and note side by side; notes open |
| First job title | 304 px from the top at 360 and 390 px, 260 px at 768 px | 268 px at 1280 px |
| Scrolls | The page | The page |

Screen-reader order: skip link · wordmark · search · the filters group (each chip as a toggle button
with its state, "Filter" as a collapsed button, "Clear") · count line (live region) · the toggles ·
"How this search ran" button · any notice (status) and machine lines · [the search's margin note, from
1180 px: an `aside`] · the results list ("Results, best first", n items) · for each item: its label
("1st: Senior Backend Engineer, Ledger, Quarrylane"), title (h2), company and location, workplace, pay,
age, the quote and its source, the copies button or "View ad" and "Apply" (each link's accessible name
ends with the job title: `aria-label="View ad: {title}"`, and `"View ad: {title}, {location}"` in a
copies list), then the `aside` "Why this ranked 1st": by meaning, by words, score, best passage, and the
button · footer.

Headings: there is no visible `h1` on results. Add a visually hidden `h1` first in `main`:
"Search results for {query}" (the mock does not have it). Job titles are `h2`; panel headings `h3`;
note headings `h4`.

### 4.3 Results, explained (`#explain`)

The panel (3.8) sits between the header block and the results, as wide as the frame, and pushes the
results down. Below 1180 px its three parts stack in the order word search, filters, fusion and timings.
An open note below 1180 px shows the lines and then the detail, in the card's column; from 1180 px the
detail extends the note down the margin, and the card's row grows to hold it.

Screen-reader order: as 4.2, with the panel (a labelled region with three `h3`) between the header
block and the list, and each open note's detail after its button.

### 4.4 Filter editor open (`#editor`)

The editor (3.3) opens between the chips and the count line at every width, 640 px wide at most, and
pushes everything below it down. Screen-reader order: chips · "Filter" (expanded) · "Clear" · the group
"Add or change filters": seven fieldsets, each announced by its legend · "Done" · count line.

### 4.5 Loading (`#loading`)

As 4.2 down to the chips, then 3.13. Shown while a search is pending (a Suspense fallback or a pending
transition; either way the search box and chips keep their current values and stay usable). Screen-reader
order: search · filters · status "Searching the jobs, then ranking them". The skeleton is hidden from it.

### 4.6 No results (`#empty`, `#no-match`)

As 4.2 down to the machine lines, then 3.11 in place of the list. The same at both widths: the column
is 640 px; from 1180 px the search's margin note is still beside the search box.

### 4.7 Search by meaning unavailable, and the other notices (`#text-only`, `#retried`)

As 4.2, with the notice (3.6) under the tools row and before the results, 640 px wide at most. In
words-only mode each note has no "by meaning" rank: its first line reads "unavailable for this search"
with an empty lane, and the folded row shows the word rank only.

### 4.8 Search unavailable (`#unavailable`) and invalid input (`#invalid`)

Unavailable: header, search box (with the query), then 3.12. No chips, count line, margin note or panel.
Invalid: header, search box in its invalid state with the message under it, chips. Nothing else: no
count line and no list. The focus is in the box.

### 4.9 Out of scope, for reference (`#parsed`, `#match`, `#match-result`, `#match-used-up`)

Not specified here. PR 9 and PR 10 get their own handoff notes; the mock shows where they will sit so
PR 7 leaves room: the sentence reading becomes the first column of the panel, and the CV match is its
own route.

---

## 5. The data contract

What each screen shows, and where it comes from. `R` is the search result (`SearchResult`,
`src/lib/rag/search-schema.ts`), `card` one of `R.jobs`, `P` the parse result (`ParseQueryResult`,
`src/lib/llm/parse/parse-query.ts`, **PR 9**). "Constant" means an exported constant in the app's own
code, not a field of the result. Formats: ms `≥ 10` as a whole number with a thousands separator, under
10 with one decimal; scores with four decimals; shares as a percentage with one decimal.

Six fields are optional in the schema until both sides are deployed (`matchedChunks`, `chunksTotal`,
`countries`, `regions`, `department`, and `terms.retried`): the fallback when one is absent is in the
row.

### 5.1 Header block

| The screen shows | Field | Exists today |
|---|---|---|
| The query in the search box | `R.query` (the address's `q` while loading) | yes |
| One chip per filter that is on | `R.filters.*`; labels from the table in 3.2 | yes |
| A company chip's label | `R.filters.companies[]` is a slug; the company's name | **no** (M10) |
| Off chips | Client state | n/a |
| "**20 best matches** of 199 jobs. No filters on." | `R.jobs.length`; `R.counts.jobsPassingFilters` (with no filter on, that count is the whole corpus) | yes |
| "**5 of 199 jobs** pass your filters": the 5 | `R.counts.jobsPassingFilters` (counts ads: each copy of an ad counts) | yes |
| …the 199 | Total jobs in the corpus, on a filtered search | **no** (M2) |
| "; the word search found 3" | `R.mode.used === "text"` and `R.counts.jobsRetrieved` | yes |
| " Showing the best 20." | `R.counts.cards > R.jobs.length`; `R.jobs.length` | yes |
| " 1 more has no published salary." and the "(1)" on the toggle | Jobs that pass every other filter and have no published salary | **no** (M3) |
| "Include no-salary jobs" shown, and pressed or not | `R.filters.salaryMinEur !== null`; `R.filters.includeNoSalary` | yes |
| "Include no-workplace jobs" | `R.filters.workplace.length > 0 && R.filters.includeUnknownWorkplace` | yes |
| Margin note: "hybrid · 200 passages by meaning, 87 by words" | `R.mode.used`, `R.vector.hits`, `R.text.hits` | yes |
| Margin note: "words only · search by meaning unavailable" | `R.mode.used === "text"` | yes |
| Margin note: "27 ms" | `R.timings.total` (the search's own time; the hop from the app to the search service is not in it) | yes |
| Margin note: "filters set by hand" | Fixed text in PR 7 | yes |
| Margin note: "too common for the word search: “engineer”" | `R.terms.dropped[].word` is the **stem** ("engin"); the word as typed | **no** (M5) |
| The notice's reason line | `R.mode.degraded.detail` | yes |
| "Search by meaning is paused" and when it returns | Not in `R` (`mode.requested` is `"text"`, `degraded` is null). The page's own limiter call returns it: `Refusal.scope`, `Refusal.retryAt` (`src/lib/limits/refusal.ts`), numbers from `LIMITS.search` | yes, outside the result (M11) |
| "“senior” and “engineer” are too common…": the words | `R.terms.dropped[].word` (stems); as typed | **no** (M5) |
| …"over 10% of all passages" | Constant `MAX_DF` (`search.ts`) | yes, constant |
| …"Your filters pass only 2 jobs and the other words found none of them" | `R.terms.retried.jobsPassingFilters`, `R.terms.retried.firstPassJobs` (absent or null: no line) | yes |
| "Every word here is common…" | `R.terms.allCommon` | yes |
| "16 ads matched, shown as 3 results…" | `R.counts.jobsRetrieved`, `R.counts.cards` | yes |
| "Ignored: workplace “moon”…" | `R.filtersDropped[]`, each `field: "value"` | yes |

### 5.2 A card

| The screen shows | Field | Exists today |
|---|---|---|
| Position "1" | Index in `R.jobs`, plus 1 | yes |
| Title | `card.title` | yes |
| Company | `card.company.name` | yes |
| Location | `card.location` when `card.copies.length === 1`; "3 locations" (`card.copies.length`) otherwise | yes |
| Workplace tag | `card.workplace` (null: "Workplace not stated") | yes |
| Pay, as published | `card.salary.published` (one string, as the ad gave it, perks included: "€105K – €130K • Offers Equity") | yes |
| "≈ €147k – €184k a year" | `card.salary.minEur`, `card.salary.maxEur` | yes |
| Whether to show that euro line (only when the published figure is not already euros a year) | The published figure's currency and pay period | **no** (M9) |
| "Pay not published" | `card.salary.published === null && card.salary.maxEur === null` | yes |
| "5 months ago" | `card.publishedAt` (null: leave the age and its dot out). In a `<time datetime>` | yes |
| The quoted passage | `card.bestChunk.text`: the **whole** passage, up to 1,500 characters of plain text with line breaks, list dashes and heading marks. A short excerpt | **no** (M13) |
| Which words are underlined | The words of the passage the word search matched | **no** (M6) |
| "From the ad, under “You’ll need”" | `card.bestChunk.section` (empty string: "From the top of the ad") | yes |
| "The same ad in 3 locations" and its rows | `card.copies[]`: `location`, `jobUrl` (the card's own copy is first) | yes |
| A date on each copy's row | Per copy | **no** (M7) |
| "Apply" on each copy's row | Per copy | **no** (M8) |
| "View ad", "Apply" | `card.jobUrl`, `card.applyUrl` | yes |

### 5.3 The note on a card

| The screen shows | Field | Exists today |
|---|---|---|
| "by meaning · passage #3 of 200" | `card.bestChunk.vectorRank`, `R.vector.hits`. Use the **best chunk's** ranks, not `card.vectorRank` (the job's best rank over any passage): only the best chunk's ranks add up to the score | yes |
| "by words · passage #1 of 87" | `card.bestChunk.textRank`, `R.text.hits` | yes |
| "this passage: not found; another passage of this job is #14" | `card.bestChunk.textRank === null`, `card.textRank` (same for meaning) | yes |
| "not found: no passage says “python” or “backend”" | `card.textRank === null`, `R.text.hits < SEARCH_DEPTH`, and the first two `R.terms.kept[].word` (stems; as typed: M5) | partly (M5) |
| "unavailable for this search" | `R.mode.used === "text"` | yes |
| The lane marks | The same two ranks; scale to constant `SEARCH_DEPTH` (200) | yes |
| "1/(60+3) + 1/(60+1) = 0.0323 → 1st" | The two ranks, constant `RRF_K` (`fuse.ts`), `card.score`, the position | yes |
| "best passage “You’ll need” · 3 of 9 matched" | `card.bestChunk.section`, `card.chunksMatched`, `card.chunksTotal` (absent: "3 matched") | yes |
| "All 3 matched passages" / "The best 5 of 9 matched passages" | `card.chunksMatched`, `card.matchedChunks.length` (at most `MATCHED_CHUNKS_MAX`, 5; absent: show the best chunk alone) | yes |
| Folded row: "● meaning #3 · ◆ words #1 · Why 1st" | The same ranks and position | yes |
| "Filters it passed, and by what": one row per filter that is on | `R.filters` against the card | yes |
| …"workplace: Remote" / "no workplace stated; included because you asked" | `card.workplace`, `R.filters.includeUnknownWorkplace` | yes |
| …"region tag: EU" / "country tags: DE, ES, PL, in the EU" / "region tag: Worldwide, which passes every location filter" | `card.regions`, `card.countries` (absent: leave the row out), with `regionsContaining` / `REGION_COUNTRIES` (`src/lib/normalise/regions.ts`) | yes |
| …"top of the range ≈ €184k ≥ €100k" / "no salary published; included because you asked" | `card.salary.maxEur`, `R.filters.salaryMinEur`, `R.filters.includeNoSalary` | yes |
| …"function: engineering, from the department “Platform”" | `card.function`, `card.department` (absent or null: "function: engineering") | yes |
| …"seniority: senior, read from the title" | `card.seniority` | yes |
| …"posted 11 days ago" | `card.publishedAt` | yes |
| …"employment type: Full-time" / "company: Quarrylane" | `card.employmentType`, `card.company.name` | yes |
| Each matched passage: section, "● #3 ◆ #1 = 0.0323", text | `card.matchedChunks[]`: `section`, `vectorRank`, `textRank`, `score`, `text` | yes |
| "Reciprocal rank fusion: each search adds 1/(60 + rank)…" | Constant `RRF_K` | yes, constant |

### 5.4 The panel

| The screen shows | Field | Exists today |
|---|---|---|
| Word table: the word | `R.terms.kept[].word`, `R.terms.dropped[].word`: stems. As typed | **no** (M5) |
| Word table: "passages" (49) | How many passages hold the word | **no** (M4) |
| Word table: "share" (3.1%) | `df × 100` (null: "none") | yes |
| Word table: kept / dropped / second pass | Which list the word is in; "second pass" for dropped words when `R.terms.retried` is not null | yes |
| "…more than 10% of the 1,592 passages…": the 1,592 | Total passages in the corpus | **no** (M4) |
| The filters, as JSON | `R.filters` | yes |
| "…200 passages ranked by meaning, 87 by words…" | `R.vector.hits`, `R.text.hits` | yes |
| Timing rows: embed, terms, count, candidates, vector, text, fuse, details, total | `R.timings.*` (a stage that did not run is absent: no row) | yes |
| embed: "voyage-4, 512 dimensions · 6 tokens" / "query vector from the cache" / "failed: no query vector…" | Constants `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS` (`src/lib/embedding-config.ts`); `R.embedding.tokens`; `R.embedding.source`; `R.mode.degraded` | yes |
| candidates: "311 passages inside the filters: few enough for an exact scan" | `R.vector.candidates`, `R.vector.path` | yes |
| vector: "exact scan" / "HNSW index, top 200 passages" | `R.vector.path`, constant `SEARCH_DEPTH` | yes |
| text: "two passes: the kept words, then all of them" | `R.terms.retried` | yes |
| details: "loads the 5 cards and their copies" | `R.jobs.length` | yes |

### 5.5 Home

| The screen shows | Field | Exists today |
|---|---|---|
| "Search **199** open jobs…" | Total jobs in the corpus. The home page makes no search request | **no** (M1) |
| "199 jobs at 19 companies · updated 10 Dec 2026, 06:10 UTC" | Jobs, companies with at least one job, the time of the last finished crawl. The search service's `GET /v1/health` has `lastCrawl.ageHours`, but the app has no client for it and it has no counts | **no** (M1) |
| The four examples, the example card | Fixed content | yes |

### 5.6 Outside PR 7

| The screen shows | Field | Exists today |
|---|---|---|
| PR 9: chips read from the sentence | `P.filters` | yes (PR 9a, merged; no page calls it yet) |
| PR 9: "sentence read by claude-haiku-5-5 (cached)" | `P.model`, `P.source` | yes |
| PR 9: cost of the call | `P.call.costUsd`, a decimal string (`P.call` is null on a cache hit) | yes |
| PR 9: "Not filtered: visa sponsorship" | `P.notFilterable[]` | yes |
| PR 9: values the validation dropped | `P.dropped[]` | yes |
| PR 9: the line shown when the parse failed | `P.message` (when `P.ok === false`) | yes |
| PR 9: which words of the sentence became which filter (the underlined words and their labels) | A mapping from spans of the query to filters | **no** (M14) |
| PR 9: "812 tokens in, 143 out" | Tokens of the call (they are on the `llm_usage` row, not in `P`) | **no** (M14) |
| PR 9: "412 ms" and the "parse" timing row | Time of the parse (the page can time the call itself) | **no** (M14) |
| PR 9: "What the model returned", as the model's own JSON | `P` carries the mapped result (`filters`, `semanticQuery`, `keywords`, `notFilterable`), not the raw answer | **no** (M14) |
| PR 10: every text and number on the CV match screens | No result type exists yet | **no**, not audited here |

### 5.7 What is missing, and what each screen does meanwhile

Every screen can ship without every item below. None of them needs a second request on the results
page: M2 to M8 are values the search already computes or can read in the queries it already runs. M1 is
the exception, because the home page has no search request at all.

| | Missing | Ships without it? | Meanwhile the screen shows | What would close it |
|---|---|---|---|---|
| M1 | Home: total jobs, number of companies, time of the last crawl | Yes | Heading "Search open jobs in plain words, then see *why each result ranked where it did.*" and **no corpus line** | A small read the home page can call and cache for minutes: `{ jobs, companies, lastCrawlAt }` |
| M2 | Total jobs in the corpus on a filtered search | Yes | "**5 jobs** pass your filters." ("**1 job** passes your filters.") | `counts.jobsTotal` |
| M3 | Jobs passing every other filter that have no published salary | Yes | The sentence is left out; the toggle reads "Include no-salary jobs" with no number | `counts.jobsNoSalary`, when a floor is set and `includeNoSalary` is false |
| M4 | Passages per word, and passages in the corpus | Yes | The "passages" column is left out (share stays); the paragraph says "…in more than 10% of all passages…" | The count behind `df` on each term, and the corpus's chunk count |
| M5 | Each word as the visitor typed it (the result has stems: "engin", "softwar") | Yes | The table's first column is headed "word stem" and shows the stem. Sentences count instead of naming: "2 of your words are too common…", "1 of your words is too common for the word search". The note's "not found" line reads "not found: none of this job’s passages has your words" | On each term, the query's own word or words that gave the stem |
| M6 | Which words of a passage the word search matched | Yes | Rule: underline a word of the passage when, lower-cased, it starts with one of `terms.kept[].word` of three letters or more (when `terms.retried` is set, `terms.dropped[]` too). A word is a run of letters or digits. This misses forms whose stem is not their prefix ("delivery" has the stem "deliveri") and can catch a longer word ("game" in "gameplay") | Character ranges per passage, or agree that the rule is the design |
| M7 | A date per copy | Yes | Copy rows show the location and "View ad" only; the card's date is its own copy's | `copies[].publishedAt` |
| M8 | An apply link per copy | Yes | Copy rows have "View ad" only. **A card with copies therefore has no "Apply" link at all**; the visitor applies from the ad | `copies[].applyUrl` |
| M9 | Currency and pay period of the published salary (not stored) | Yes | Rule: show "≈ €{min}k – €{max}k a year" after the published text when `maxEur` is not null and the published text either has no "€" or contains "per hour", "per day", "per week" or "per month" (any case). When `published` is null and `maxEur` is not, show the euro line alone. With only one bound: "≈ up to €184k a year" / "≈ from €147k a year". The mock's ", at 2,080 hours" is cut | Nothing; the rule is enough |
| M10 | A company's name for a company chip | Yes | The slug. PR 7 has no control that sets it; it can only arrive in a hand-written address | Nothing for PR 7 |
| M11 | Why the page asked for words only | Yes | Not a backend gap: the page already holds the `Refusal` when its own limiter says no. It must pass it to the notice (section 6, state 8) | Nothing in the result |
| M12 | A way to ask for results after the first 20 (`limit` goes to 50; there is no offset) | Yes | "Showing the best 20." and nothing to press | Not for PR 7 |
| M13 | An excerpt of the best passage | Yes | Rule, applied in the browser to `bestChunk.text`: split into lines; drop empty lines and lines that start with a pipe; strip a leading "- ", "* ", "• ", "1. " or "#" marks; take the first line with an underlined word, else the first line; if it is longer than 280 characters, cut at the last ". ", "? " or "! " before 280, else at the last space, and add "…". In "Every passage that matched" show up to 600 characters by the same cut, with `white-space: pre-line`. **The mock's passages are single sentences, so this rule has not been seen on real ad text** | An excerpt from the search, or agree that the rule is the design |
| M14 | PR 9 only: spans, tokens, parse time, the model's raw JSON | n/a for PR 7 | PR 9's decision. The mock's `parsed` view shows the full version | For PR 9's brief |

Also not in the result, by design: `MAX_DF` (10%), `RRF_K` (60), `SEARCH_DEPTH` (200),
`MATCHED_CHUNKS_MAX` (5), the embedding model and the 2 second embed timeout
(`QUERY_EMBED_TIMEOUT_MS`). The page reads them from the same source files the search uses. If the
search service and the app are ever deployed from different commits, the numbers on the page can
disagree with what ran.

---

## 6. Every state the search can be in

The page's input is a `SearchOutcome` (`src/lib/search/client.ts`): `{ ok: true, result }`,
`{ ok: false, reason: "invalid_input", issues }` or `{ ok: false, reason: "unavailable", … }`. `R` is
`result`. `F` means a filter is on: `hasFilters(R.filters)` (`src/lib/rag/filters.ts`). States 4 to 13
can combine; they stack in the order given under "Order" at the end.

Copy is exact. Quotes are typographic (“ ” ’). `{…}` is a value. Where the words depend on a missing
field, the second version is what ships until the field exists.

| # | State | When | The page shows | Mock view |
|---|---|---|---|---|
| 1 | Loading | A search is pending | Search box and chips as they are; status line; three skeleton blocks | `#loading` |
| 2 | Results | `R.jobs.length > 0` | Count line, tools, cards | `#results` |
| 3 | Results, explained | The visitor opened the panel or a note | 3.8, 3.10 | `#explain` |
| 4 | No job passes the filters | `R.counts.jobsPassingFilters === 0` | Empty state A | `#empty` |
| 5 | Nothing found inside the filters | `F`, `jobsPassingFilters > 0`, `R.jobs.length === 0` | Empty state B | `#no-match` |
| 6 | Nothing found, no filters | not `F`, `R.jobs.length === 0` | Empty state C | not in the mock |
| 7 | Search by meaning unavailable | `R.mode.degraded !== null` | Notice, one reason of six; results by words | `#text-only` |
| 8 | Search by meaning paused by the limit | The page's limiter refused the `search` action, so it asked for `mode: "text"` | Notice, paused version; results by words | not in the mock (same component as 7) |
| 9 | Words dropped as too common | `R.terms.dropped.length > 0` and `R.terms.retried` null or absent | A line in the margin note from 1180 px; the word table in the panel at every width | `#results` (desktop), `#explain` |
| 10 | Dropped words searched anyway | `R.terms.retried` not null | A machine line; "second pass" in the word table | `#retried` |
| 11 | Every word is common | `R.terms.allCommon` | A machine line | not in the mock |
| 12 | Copies collapsed | `R.counts.jobsRetrieved > R.counts.cards` | A machine line; cards with "The same ad in n locations" | `#results-copies` |
| 13 | Filter values ignored | `R.filtersDropped.length > 0` | A machine line | not in the mock |
| 14 | Invalid input | Empty or over-long query, or `reason === "invalid_input"` | The search box's invalid state; no list | `#invalid` |
| 15 | Search unavailable | `reason === "unavailable"` (any `cause`, any `detail`) | 3.12 | `#unavailable` |

### The words

**1 Loading.** `Searching the jobs` (600) `then ranking them` (muted).

**2 The count line.** One sentence built from parts, in this order:

| Case | Words |
|---|---|
| Not `F`, results | **{R.jobs.length} best matches** of {jobsPassingFilters} jobs. No filters on. |
| Not `F`, none | **No matches** in {jobsPassingFilters} jobs. No filters on. |
| `F` | **{jobsPassingFilters} of {total} jobs** pass your filters. Singular: **1 of {total} jobs** passes your filters. |
| `F`, until M2 | **{jobsPassingFilters} jobs** pass your filters. Singular: **1 job** passes your filters. |
| …`R.mode.used === "text"` and `0 < jobsRetrieved < jobsPassingFilters` | Before the full stop: `; the word search found {jobsRetrieved}` |
| …`R.counts.cards > R.jobs.length` | Appended: ` Showing the best {R.jobs.length}.` |
| …after M3, from 1180 px, when the number is above 0 | Appended: ` {n} more has no published salary.` (plural: `have`) |

Numbers use a thousands separator (`4,191`). Toggles: `Include no-salary jobs` (after M3:
`Include no-salary jobs ({n})`), `Include no-workplace jobs`. Buttons: `How it ran` below 1180 px,
`How this search ran` from 1180 px; both have the accessible name "How this search ran".

**The search's margin note** (from 1180 px), one line each:

- `hybrid · {vector.hits} passages by meaning, {text.hits} by words`, or `words only · search by meaning unavailable`
  (in state 8: `words only · search by meaning paused`)
- `{timings.total} ms · filters set by hand`
- State 9: `too common for the word search: “engineer”` (several: `“senior”, “engineer”`). Until M5:
  `1 of your words is too common for the word search` / `{n} of your words are too common for the word search`
- `How this search ran`

**4 Empty state A.** Heading: `No jobs pass these filters.` Text: `Rewording will not help: the filters
removed every job before the search ran.` Buttons, in this order: `Include jobs with no published salary`
(when a salary floor is on and `includeNoSalary` is false), one `Switch off “{chip label}”` per chip
that is on, and `Switch off every filter` when more than one is on.

**5 Empty state B.** Heading: `None of the {jobsPassingFilters} jobs your filters pass has these words.`
(singular: `The 1 job your filters pass does not have these words.`) Text: `Try other words, or switch a
filter off.` When `R.mode.used === "text"`, the text is instead: `Search by meaning would look past the
exact words, but it is unavailable right now. Try other words, or switch a filter off.` Buttons as in 4.

**6 Empty state C.** Heading: `No ad has these words.` Text: `Check the spelling, or say it another way.`
When `R.mode.used === "text"`: `Search by meaning would look past the exact words, but it is unavailable
right now. Check the spelling, or say it another way.` No buttons.

**7 Search by meaning unavailable.** Notice heading: `Search by meaning is unavailable.` Sentence:
`These results come from word matching only, so jobs that say it in other words are missing.` Reason
line, by `R.mode.degraded.detail`:

| `detail` | Reason line | "Try again" |
|---|---|---|
| `not_configured` | No embedding provider is set up on this deployment. | no |
| `timeout` | The embedding provider took longer than 2 seconds to answer. | yes |
| `rate_limited` | The embedding provider’s rate limit was reached. | yes |
| `provider_error` | The embedding provider answered with an error. | yes |
| `bad_embedding` | The embedding provider sent an answer that could not be used. | yes |
| `internal` | Something failed on our side before the search by meaning could run. | yes |

"Try again" runs the same search again (the same address). A `detail` the page does not know (a newer
service) gets the `internal` line. The 2 in the timeout line is `QUERY_EMBED_TIMEOUT_MS ÷ 1000`.

**8 Paused by the limit.** The same notice. Heading: `Search by meaning is paused.` Sentence: the same
as state 7. Reason line, from the limiter's `Refusal`:

| Refusal | Reason line | "Try again" |
|---|---|---|
| `rate_limited`, `scope: "ip"` | This address has run more than 120 searches this hour. Search by meaning is back at {HH:MM} UTC. | no |
| `rate_limited`, `scope: "global"` | The site has reached today’s limit of 20,000 searches by meaning. It is back at 00:00 UTC. | no |
| `unavailable` | The counter behind the search limit could not be reached, so search by meaning is off for now. | yes |

`{HH:MM}` is `retryAt` in UTC; the two numbers are `LIMITS.search`. `src/lib/limits/messages.ts`
already has a line for this case ("Showing keyword matches only right now."); it says less than the
notice does. PR 7 should make that function return the reason line above, so there is one source for
the words. (Whether PR 7 or a later PR calls the limiter from the page is the CTO's call; the state
is specified either way.)

**9 Words dropped.** The margin-note line above, and in the panel the paragraph under the word table:
`A word found in more than 10% of the {chunks} passages is dropped. It matches almost everything, and
Postgres full-text search cannot discount it.` Until M4: `…in more than 10% of all passages is dropped.…`

**10 Dropped words searched anyway** (new with PR 5d). It only happens in words-only mode, inside
filters that pass 50 jobs or fewer, so it always appears under the notice of state 7 or 8. Machine line:

> “senior” and “engineer” are too common to search by default: each is in over 10% of all passages. Your
> filters pass only 2 jobs and the other words found none of them, so these words were searched too.

Built as: `{words} {is|are} too common to search by default: {it is|each is} in over 10% of all
passages. Your filters pass only {retried.jobsPassingFilters} job{s} and the other words found
{retried.firstPassJobs, or "none" for 0} of them, so {this word was|these words were} searched too.`
Words are joined as `“a”`, `“a” and “b”`, `“a”, “b” and “c”`. Until M5 the sentence opens
`1 of your words is too common…` / `{n} of your words are too common…`.

In the panel, dropped rows read `second pass` instead of `dropped`, and the paragraph under the table
gains: ` Inside a small set of filtered jobs the dropped words are searched after all, in a second pass
that ranks after the first.` The margin note has no "too common" line in this state.

**11 Every word is common.** Machine line: `Every word here is common: each is in over 10% of all
passages. The word search kept them all, so expect loose matches by words.` In the table every row reads
`kept`.

A query with no searchable word at all (`terms.kept` and `terms.dropped` both empty: "the", "and of")
shows, in place of the word table: `No word here can be searched by words: the word search ignores words
like “the” and “of”.`

**12 Copies collapsed.** Machine line: `{jobsRetrieved} ads matched, shown as {cards} results: the same
ad posted in several places is one result.` When `cards > R.jobs.length`: `{jobsRetrieved} ads matched
and count as {cards} results: the same ad posted in several places is one result.` On the card:
`{n} locations` in the facts line and the button `The same ad in {n} locations`.

**13 Filter values ignored.** Machine line, one for all: `Ignored: {field} “{value}”. It is not a filter
this site knows.` Several: `Ignored: workplace “moon”, seniority “wizard”. They are not filters this
site knows.` Field names in words: workplace, country, region, function, seniority, employment type,
company. Each `filtersDropped` entry is `field: "value"` with the value JSON-quoted; parse it, do not
print it raw.

**14 Invalid input.** Under the search box (`role=alert`), the box in its invalid state, focus in the box:

| Case | Words |
|---|---|
| Empty, or only spaces (caught in the browser; never sent) | Type a few words to search for. Filters narrow the jobs down; your words rank them. |
| Over 2,000 characters (the box cannot hold more, `maxlength`; an address can) | That search is longer than 2,000 characters. Shorten it and search again. |
| The search answered `invalid_input` for anything else | This search could not be run as written. Change it and search again. |

An address with filters and no `q` is the first case: filters alone do not search.

**15 Search unavailable.** Heading: `Search is unavailable right now.` Text: `The search service did not
answer. Nothing is wrong with your search: it is kept in the address bar, so you can try again in a
minute.` Button: `Try again`. The same words for every `cause` and `detail`; those go to the log, not
the page.

### Other fixed words

| Where | Words |
|---|---|
| Card | `View ad` · `Apply` · `Pay not published` · `Workplace not stated` · `{n} locations` · `From the ad, under “{section}”` · `From the top of the ad` |
| Age | `today` · `yesterday` · `{d} days ago` (under 60 days) · `{round(d ÷ 30)} months ago` (under 365) · `over a year ago` |
| Note lines | `by meaning` · `by words` · `passage #{rank} of {hits}` · `unavailable for this search` · `best passage` · `“{section}” · {chunksMatched} of {chunksTotal} matched` |
| Note, no rank for the best passage | Another passage of the job has one: `this passage: not found; another passage of this job is #{card.textRank}`. None has, and the list was not full (`hits < 200`): `not found: no passage says “{a}” or “{b}”` (the first two kept words; until M5 `not found: none of this job’s passages has your words`). None has, and the list was full: `not in the top 200` |
| Note, sum | `1/(60+{a}) + 1/(60+{b}) = {score} → {nth}`; a missing rank is `0` |
| Note button | Below 1180 px: `● meaning #{a} · ◆ words #{b}` then `Why {nth}` (`◇ words: none` with no word rank). From 1180 px: `All {n} matched passages` (`All 1 matched passage`; `The best 5 of {n} matched passages` when cut) |
| Note detail | `Filters it passed, and by what` · `Every passage that matched` · ` · best` · `Reciprocal rank fusion: each search adds 1/(60 + rank). A job keeps the score of its best passage.` |
| Panel headings | `The word search` · `The filters this search ran with` · `How two lists become one` · `Where the time went` |
| Panel, word table | Headers `word` (until M5 `word stem`) · `passages` (after M4) · `share`; last column `kept` · `dropped` · `second pass` |
| Panel, filters | `Read from the address bar and checked against closed lists before the search runs. Shown as plain text, never as HTML.` |
| Panel, fusion | Hybrid: `Both searches run inside your filters: {vector.hits} passages ranked by meaning, {text.hits} by words. A passage scores 1/(60 + rank) in each list, added. A job keeps its best passage’s score, and copies of one ad collapse into one card.` Words only: `Word search only. Search by meaning did not run, so nothing was fused: a passage scores 1/(60 + its rank by words).` |
| Panel, timing notes | embed: `{model}, {dimensions} dimensions · {tokens} tokens` / `query vector from the cache` / `failed: no query vector, so no search by meaning` · terms: `how common each word is` · count: `jobs passing the filters` · candidates: `{n} passages inside the filters: few enough for an exact scan` (path `hnsw`: `5,000 or more passages inside the filters: the index is faster`) · vector: `exact scan` / `HNSW index, top 200 passages` · text: `full-text search, top 200 passages` / `two passes: the kept words, then all of them` · fuse: `RRF, then one result per job` / `one list only, then one result per job` · details: `loads the {n} cards and their copies` · `total` |
| Panel, under the timings | `Embed, terms and count run side by side, and so do the two searches, so the total is less than the sum.` |
| Keys hint | `/` search · on a result: `j` `k` next, previous · `e` explain |
| Home | Placeholder `Describe the job you want` · `Try one` · `Every result carries a note like this one` · heading and corpus line as in 5.5 and M1 |
| Footer | `Jobs come from public job boards hosted on Ashby. Not affiliated with or endorsed by Ashby.` |

**Order** under the tools row: the notice (7 or 8), then machine lines in this order: searched anyway
(10), every word common (11), copies (12), ignored values (13). Machine lines 10 to 12 are not shown
when there are no results; 13 always is.

Spec §3.1 names the first link "View on Ashby". The design says "View ad": the footer already says
where the jobs come from, and the button should not suggest the site is Ashby's.

---

## 7. Accessibility

Measured by `design/07-search/final/screenshot.cjs` on every view at 360 and 1280 px in both themes;
the full output is `final/measurements.txt`. A miss fails the script.

### Contrast, text (WCAG 1.4.3, needs 4.5:1)

Every foreground and background pair found in the rendered pages, plus the hover pairs from the tokens.
The smallest text anywhere is 12 px.

| Text | On | Light | Dark |
|---|---|---|---|
| `--c-ink` | `--c-bg` | 18.58 | 15.86 |
| `--c-ink` | `--c-surface` (chip and button hover) | 17.18 | 14.55 |
| `--c-ink` | `--c-tint` (the panel) | 16.62 | 14.27 |
| `--c-ink` | `--c-line` (pressed chip) | 14.58 | 11.76 |
| `--c-on-ink` | `--c-ink` (Search button, pressed switch) | 18.58 | 15.86 |
| `--c-on-ink` | `--c-ink-hover` | 13.41 | 18.56 |
| `--c-muted` | `--c-bg` | 6.83 | 7.87 |
| `--c-muted` | `--c-surface` | 6.32 | 7.22 |
| `--c-muted` | `--c-tint` | **6.11** | **7.08** |
| `--c-machine` | `--c-bg` | 7.24 | 9.20 |
| `--c-machine` | `--c-surface` | 6.69 | 8.44 |
| `--c-machine` | `--c-tint` | 6.47 | 8.28 |

Lowest: 6.11 light, 7.08 dark. Do not put `--c-control`, `--c-line` or `--c-skeleton` behind or under
text: they are not text colours.

### Contrast, non-text (WCAG 1.4.11, needs 3:1)

| What | Pair | Light | Dark |
|---|---|---|---|
| Borders of controls | `--c-control` on `--c-bg` | 3.78 | 4.54 |
| Borders of controls on a hover fill | `--c-control` on `--c-surface` | **3.50** | **4.16** |
| Focus ring | `--c-focus` on `--c-bg` / `--c-surface` | 7.24 / 6.69 | 9.20 / 8.44 |
| Rank marks, bars, the underline of a matched word | `--c-machine` on `--c-bg` / `--c-surface` / `--c-tint` | 7.24 / 6.69 / 6.47 | 9.20 / 8.44 / 8.28 |
| Selected switch, check box, ink rule | `--c-ink` on `--c-bg` | 18.58 | 15.86 |

`--c-line` (hairlines between rows) is decoration and is below 3:1 on purpose; nothing depends on
seeing it.

### Not by colour alone

On and off chips differ by border style, a filled or hollow dot and a strike-through. Meaning and words
differ by shape (dot, diamond) and by label. A dropped word is struck through and labelled. Errors are
words. Matched words are underlined.

### Focus order

Results, measured: skip link → wordmark → search box → Search → each chip in order → Filter → Clear →
(the editor's controls, top to bottom, then Done, when open) → Include no-salary jobs → (Include
no-workplace jobs) → How this search ran → (Try again, in a notice) → first result → its copies button
or View ad → Apply → its note button → second result → … → footer links.

From 1180 px "How this search ran" is the button in the margin note, which comes after the notice in
the DOM; the order is otherwise the same. Home: skip link → wordmark → search box → Search → the four
examples. The focus is never moved for the visitor, except: into the search box on `/`, back to
"Filter" when the editor closes, to a result on `j` / `k`, and kept in the search box when a search is
refused as empty.

### Targets

44 × 44 px or more for every control below 1180 px (measured from 320 to 768 px; smallest 44 px). A
chip's face is 32 px inside a 44 px button. From 1180 px with a mouse, the note button is 28 px tall
(above WCAG 2.5.8's 24 px); with `pointer: coarse` it is 44 px again. Inline links do not occur: every
link is its own 44 px row or sits in a row of them.

### Zoom and narrow screens

- **320 px wide** (WCAG 1.4.10; also a 1280 px window at 400%): all 18 views, no horizontal scrolling,
  smallest target 44 px. The search box wraps instead of scrolling sideways; chips wrap; long words break
  (`overflow-wrap: anywhere` in the box and in the JSON).
- **200% zoom** of a 1280 px window is a 640 px viewport: the single-column layout, all 18 views, no
  horizontal scrolling. Nothing is lost at 200%: the margin's content is the folded note under each
  result.
- Sizes are px, as in the mock. That passes 1.4.4 through page zoom. **Not tested:** a larger default
  font size in the browser's settings, which px sizes ignore. Moving type to rem is possible later and
  needs its own check of the 32 px chips and the 48 px box.

### Keys and announcements

- `/` is the only page-wide single-key shortcut. WCAG 2.1.4 wants such a key to be remappable or
  switchable off; it is neither. It is the convention on search pages and it never fires while typing.
  A known, small deviation. `j`, `k`, `e` act only on a focused result, which 2.1.4 allows.
- The count line is `aria-live="polite"`: it speaks after each search. Notices and the loading line are
  `role="status"`. The unavailable block and the search box's error are `role="alert"`.
- `lang="en"` on `html`. Decorative marks, lanes, key caps, the result number and the skeleton are
  `aria-hidden`; every rank they draw is also in text.
- Reduced motion: section 2.

### Not verified

Firefox and Safari were not run (only Chromium is installed here); the script fallback for
`field-sizing` was checked in a Chromium simulation. No screen reader was run; the order in section 4 is
the DOM order. Widths above 1280 px were not screenshotted: the frame stays left-anchored and 1204 px
wide, so a 1920 px window has empty space on the right.

---

## 8. What to cut first

If PR 7 runs long, cut in this order. Each cut leaves a complete page.

1. **The lanes** (the small rank tracks under "by meaning" and "by words"). The numbers stay.
2. **The explanations under each timing row.** Stage, bar and ms stay.
3. **The home page's example card.** The four examples already show what the site does.
4. **`j`, `k`, `e` and the keys hint.** Tab, Enter and `/` stay.
5. **Employment type and "Or a country" in the filter editor.** Workplace, region, salary, seniority,
   function and posted are the filters of spec §3.1; a country or an employment type in an address still
   shows as a chip.
6. **"Filters it passed, and by what" in a note.** "Every passage that matched" stays.
7. **The skeleton blocks.** The line "Searching the jobs, then ranking them" stays.
8. **Off chips staying in place.** Switching a chip off removes it. This is last because it is the part
   of Margin that shows what a filter removed; cut it only if nothing else is left.

Never cut: the escaped-text rule, the degraded states and their words, the wrapping search box, the
focus ring, the 44 px targets, reflow at 320 px, the dark theme, the address carrying the search.
