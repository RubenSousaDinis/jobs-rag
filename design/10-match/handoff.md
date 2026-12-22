# Design 10 handoff: CV match (PR 10) and the search page with parsed filters (PR 9)

For the frontend engineer building the UI of PR 9 and PR 10, and for the AI engineer writing the match
result type in PR 10a. The mock is `design/10-match/index.html` (one file, no build, no request: open it
and pick a view in the bar at the bottom, or put `#match`, `#match-result`, `#parsed-explain`, … in the
address). The measured numbers are in `design/10-match/measurements.txt`.

How to read this file: as Design 07's. Where the mock and this file disagree, **this file wins**. Where
this file is silent, copy the mock: its `<style>` block is `src/app/tokens.css` and `src/app/globals.css`
pasted unchanged (sections 1 and 2), then section 3, "NEW IN DESIGN 10", which is the specification of
every new size, gap and colour. `design/07-search/handoff.md` still holds for everything it covers,
section 0 included.

Contents: what is new · 1 scope · 2 tokens · 3 components · 4 screens and addresses · 5 data contract ·
6 states and their exact words · 7 the slot table · 8 keyboard and screen readers · 9 decisions and
open questions · 10 what to cut first · 11 amendment 91: a PDF, read in the browser.

**Review round 1 (PR #39).** The match code merged while this was in review (PR 10a,
`src/lib/llm/match/`). This file is now written against its types: `MatchOutcome`, `MatchedJob`
(`match.ts`), `JobAssessment`, `MatchLine`, `MatchCitation` (`parse-answer.ts`). What changed in this
round: section 5.1 uses the real field names; section 6.1 has the endings the code has and the first
version lacked (states 24 to 33) and corrected ones (7, 9 to 14, 22, 23); the result has a list of its jobs
at the top (3.10); a reason is one paragraph by default and a "CV" / "Job" pair only as an upgrade
(3.12); an opened passage has two forms, whole or with the cited part marked (3.12); source lines no
longer say "passage 6 of 11"; `lang` attributes are gone; section 9 records the CTO's decisions.

---

## What is new against Design 07

Nothing in Design 07's system changes: no token, no selector and no rule of `globals.css` is edited.
The additions:

| | New | Why the existing parts did not do |
|---|---|---|
| Token | `--cv-lines: 10` | The height of the CV box at rest is the one size on `/match` no token gives |
| Header | One link, "Match my CV" (`.nav`) | Design 07's header is the wordmark alone, by its own section 1 until this PR |
| Voice | **Text the model wrote is set in the sans face**, like the site. The serif stays what it was: words the employer wrote, quoted. Blue mono stays the machine's pointers: citation numbers, source lines, step times | A reason is the model's sentence about the ad, not the ad. Setting it in serif would break the promise of handoff 07, section 0, item 8 |
| Chip | A chip the model set carries a blue square where a hand-set chip has an ink dot (`.chip[data-by="model"]`) | The visitor must see which filters they did not choose |
| Lines under the chips | `.legend` (what the square means), `.unfiltered` ("Not filtered: …") | PR 9's two new facts about a search |
| Notice | A notice may hold a list of parts (`.parts`) | Two steps of one search can be off at once; two boxes would push the results down twice |
| Panel | A first section "How your sentence was read" and a `parse` row in the timings | Spec §20.5's model part, which PR 7 left out |
| Match form | `.cv` and its label, hint, count and error; `.privacy`; a refused button (`.btn[aria-disabled="true"]`) | New screen |
| The wait | `ol.steps` | New screen |
| Match result | `.verdict`; the list of jobs at the top (`.index`); an answer line (`.item`, `.claim`, `.pair`); the citation number (`.cn`); the source line and its passage (`.src-btn`, `.cited`, `.cited-facts`, and `mark` inside `.cited` for a cited part); a section shown whole (`.raw`); the two lists under the cards (`.rest`); the closing block (`.answered`) | New screen |

Three rules of Design 07 are changed on purpose. The CTO agreed to each in review round 1 (section 9,
decisions 3 and 4):

1. **The address of a search.** Design 07: "No `f` when no filter is on." From PR 9, a search address
   without `f` means "read the sentence with the model", so after the first change made by hand the
   address always carries `f`, even empty (`f=`). Section 4.
2. **Links to an ad on the match result open a new tab.** Design 07 opens them in the same tab. On
   the match result the same tab would destroy a result that cannot be reloaded. Section 3.12.
3. **`/match` is the only page that asks before it is left** (`beforeunload`), for the same reason.

---

## 1. What to build, and where

| Part | Built in | Notes |
|---|---|---|
| B. Search with parsed filters: the chips' mark, the legend, the "Not filtered" line, the panel's reading section, the parse notices, the loading words | PR 9's UI | `parseQuery` is merged (PR 9a). Section 5.2 lists what its result lacks |
| A. `/match`: form, wait, result, every refusal and failure | PR 10's UI | The result type is `MatchOutcome` (PR 10a, merged). Section 5.1 maps every screen part to its field, and lists what the screens need that the type does not carry yet (the route PR and PR 10b) |
| C. The header link and the home page's link | With PR 10, when `/match` exists | A link ships in the PR that ships its target (handoff 07, section 1) |
| The match's own "under the hood" panel (profile, prompt outline, tokens, cost) | PR 15b | **Not designed here.** The match result has a three-line margin note and one line per job; nothing opens |

Mock chrome, not product: the bar at the bottom (`.mockbar`), the toast (`.toast`), the dashed notes
(`.mocknote`), the Auto / Light / Dark switch.

**The rule for untrusted text** (handoff 07, section 1) now covers more strings. All of these are
rendered as React text nodes, never as HTML, never through a markdown renderer, and a URL inside them
is never turned into a link: every line the model wrote (`reasons`, `gaps`, `notes`, the lines of a
"not a fit" job, a section shown whole from `raw`), every cited passage and its section name, the
parse's `semanticQuery`, `keywords`, `notFilterable`, `dropped` and `message`, the outcome's `message`,
and the model ids and refusal categories. The mock's
`match-worst` and `parsed-stress` views carry `<script>`, `<img onerror>` and `<b>` in such strings;
`measurements.txt` counts the elements made from them: 0. PR 10's test should do the same.

---

## 2. Tokens

`src/app/tokens.css` unchanged, plus one line:

```css
--cv-lines: 10;   /* the CV box at rest, in lines of 16 px / 1.5 */
```

No new colour. The verdict tags, the citation numbers and the step marks are built from `--c-ink`,
`--c-on-ink`, `--c-muted`, `--c-control` and `--c-machine`. No red, green or amber anywhere: a "strong
fit" is not green and a refusal is not red (handoff 07's rule; verdicts differ by fill and border,
section 3.10).

Type styles added (all from existing sizes):

| Use | Style |
|---|---|
| A line the model wrote | sans 15/1.5, `--c-ink` |
| "CV" / "Job" labels of a pair (the upgrade, 3.12) | sans 13/22.5 px, 600, `--c-muted` |
| A row of the list of jobs (`.index a`) | sans 13/1.4; the title 600 and underlined (1 px, offset 3 px); the company `--c-muted`; a "not a fit" row: label and title 400, label `--c-muted` |
| The cited part of a passage (`.cited mark`) | the passage's own face; `--c-tint` behind it and Design 07's `mark` underline (2 px, `--c-machine`) |
| Citation number `.cn` | mono 12/1, 600, `--c-machine`, 1 px `--c-machine` border, radius 4, padding 2 px 4 px |
| Source line `.src-btn` | the `.machine` style (mono 12/1.55, `--c-machine`) |
| A passage of the ad, opened (`.cited p`) | serif 15/1.45, `--c-ink`, `white-space: pre-line` |
| The facts passage, opened (`.cited-facts p`) | sans 13/1.5, `--c-ink` |
| Caption of a passage (`.cited cite`) | sans 13/1.4, `--c-muted` |
| Verdict tag | sans 12/1, 600 (500 when dashed), padding 4 px 6 px, radius 4 |
| CV box | sans 16/1.5 (16 px: iOS zooms under that) |
| Character count | mono 12/1.5, `--c-muted` |
| Step name / state | sans 15, 600 / mono 12, 500, `--c-machine` |

Smallest text is still 12 px (measured). Longest transition is still 140 ms, 0 under
`prefers-reduced-motion` (measured).

---

## 3. Components

Selectors are the mock's. Sizes not given here are in the mock's CSS, section 3.

### 3.1 Header link: `nav.nav`

`<nav aria-label="Site">` after the wordmark, in the same 52 px row, one link: **Match my CV**. Sans
13 px, 500, underlined (offset 4 px), 44 px tall. On `/match`: `aria-current="page"`, weight 600,
underline 2 px. The wordmark stays the only way home. No second link until `/eval` and `/about` exist;
when they do, they go in the footer, not here (360 px has room for one).

### 3.2 Home page link: `p.more`

Under the corpus line, 8 px below it: a `.link`, **Or paste your CV and see which of these jobs fit,
and why →** (the arrow is `arrowOn`, the icon the examples use). One of the four examples may show the
hint `read into 4 filters` once PR 9 is live.

### 3.3 A chip the model set: `.chip[data-by="model"]`

Same chip, same size, same behaviour. Only the 7 px mark differs:

| | On | Off |
|---|---|---|
| Set by hand (PR 7) | ink dot | hollow dot, dashed border, struck through |
| Read from the sentence | **blue square** (`--c-machine`, no radius) | hollow blue square, dashed border, struck through |

Shape and colour both differ, so it does not rest on colour alone. Accessible name:
`{Kind}: {label}, read from your sentence` (hand-set: `{Kind}: {label}`, as built).

What an edit does:

- **Switching a model-set chip off** keeps it in place, struck through (PR 7's rule). Switching it back
  on keeps the square: the value is still the model's.
- **Changing its value** in the editor (a new salary floor, another region) or **adding** a chip makes
  that chip hand-set: ink dot.
- **Any change** searches again with no model call, and replaces the address with one that carries `f`
  (section 4). After a reload of that address every chip is hand-set and the off ones are gone, exactly
  as PR 7 behaves: the address says what was searched, not who chose it.
- **A new or changed sentence** starts over: it is read again and its chips replace all chips, hand-set
  ones included (section 9, decision 3).

### 3.4 The lines under the chips

In this order, each only when it has something to say, all inside the 640 px column:

1. `p.teach.machine.legend`, 4 px under the chips, when at least one chip is model-set:
   - all model-set: `■ read from your sentence` and, from 1180 px only, `. Wrong? Switch it off, or change it under Filter.`
   - mixed: `■ read from your sentence · ● set by hand`
2. `p.unfiltered` (sans 13, muted), 8 px under: `Not filtered: “visa sponsorship”. This site has no
   filter for it, so check each ad.` Section 6.2 has the plural and the long forms.
3. The count line and its tools, as built.
4. The notice, if any (section 3.5).
5. `p.teach.machine`, when the parse dropped values: `2 values the model returned were not usable and
   were dropped. See How this search ran.` (singular: `1 value the model returned was not usable and was dropped. …`)

Cost, measured: with the legend and the "Not filtered" line the first job title of the mock's parsed
search sits at 418 px on a 360 px phone and 340 px at 1280 px; Design 07's parsed view had it at
326 px. 22 px of the difference is the longer example sentence (one more line in the box); the two
lines cost about 70 px on a phone and 51 px on a desktop.

### 3.5 Notices, and two at once: `.notice`, `ul.parts`

PR 7's `.notice` unchanged: `strong` heading, one sentence, the reason in `.why.machine`, and "Try
again" only where a second try can change the answer. PR 9 adds a second kind of notice ("Automatic
filters are unavailable / paused", section 6.2) in the same place and shape.

**When both are true, one box, not two.** Heading `Two parts of this search are paused.` (or `… are
unavailable.`; when the two differ, `Two parts of this search did not run.`), one sentence for both,
then `ul.parts`: one `li` per part, each a `b` (`Automatic filters: paused.`) and its reason line in
`.why.machine`, with a 1 px `--c-line` rule above each. Automatic filters first: it happened first.
"Try again" appears once, when either part offers it.

The match pages use the same `.notice` for every refusal (section 6.1). Inside a job, a notice has no
reason line (section 3.11).

### 3.6 "How this search ran", with the model's part: `section.hood`

Three columns from 1180 px, one below it, as built. What PR 9 adds:

- **Column 1 opens with "How your sentence was read"** (before "The word search"):
  - a `.machine` line: `claude-haiku-5-5 · 812 tokens in, 143 out · $0.00015`; from the cache:
    `answer from the cache: no model call, no cost`; not read: `not read: {the reason line of the notice}`
  - `dl.reading.machine` (two columns, `auto 1fr`): `searched as` “{semanticQuery}” · `filters` the
    chips' labels, comma-separated · `not filtered` the quoted values or `nothing` · `dropped` the
    `dropped` entries joined by `; ` or `nothing`
  - a muted paragraph: `A small model reads the sentence once and returns values from closed lists.
    Changing a chip afterwards searches again and calls no model.`
- **Column 2's heading becomes "What the model read, as JSON"**: `JSON.stringify({ semanticQuery,
  keywords, filters, notFilterable }, null, 2)` of the parse result, in `pre.json`, as a text node.
  Under it: `The model’s answer after validation: a value outside the closed lists is dropped before
  the search runs. Shown as plain text, never as HTML.` (cache: prefixed with `Read from the cache:
  this sentence was read before, so no model was called. `). Then either `The search ran with exactly
  these filters.` or, after an edit by hand, a second block **"The filters this search ran with"**
  (PR 7's JSON of `R.filters`) with `Changed by hand after the reading.` When the sentence was not
  read, only that second block, with `No filter is on. Shown as plain text, never as HTML.`
- **Column 3's timings gain a first row, `parse`**, timed by the page around `parseQuery`. Its reason
  line: `claude-haiku-5-5 · 812 tokens in, 143 out · $0.00015`, or `from the cache`, or `no answer in
  2.5 seconds: stopped`, or `refused before any model call`. The total is parse + the search's total.
  The closing sentence gains a first clause: `The model reads the sentence first; the search runs with
  what it returned. Embed, terms and count run side by side, …`. No `parse` row after an edit by hand
  (no model was asked).

The search's margin note (`.searchnote`, desktop only) keeps its three lines; the second becomes
`{ms} · {reading}` with one of: `sentence read by claude-haiku-5-5 in 412 ms` · `sentence read from
the cache, no model call` · `filters changed by hand, no model call` · `sentence not read: no filters`.

### 3.7 Loading: `p.stages`

For the second or so the parse takes: `Reading your sentence` (600) `then searching the jobs` (muted),
over PR 7's three skeleton cards, `aria-busy` on `main`. The chips row shows only "+ Filter" until the
reading is back. When the address carries `f`, no model is asked and PR 7's words stay.

### 3.8 The match form

One column, 640 px; the margin holds a three-line machine note from 1180 px
(`a match runs 2 model calls and 3 searches` / `usually 8 to 20 s · about $0.10, paid by this site` /
`kept afterwards: counters and a daily hash of your IP address`). The third privacy line names the
hashed address because spec §11 stores one for the limit; "nothing is stored" alone would be false.

| Part | Spec |
|---|---|
| `h1.page-h` | **Match my CV**. Takes the focus (`tabindex="-1"`) when the form comes back from the wait |
| `p.lead` | `Paste your CV. A model reads it against the open jobs closest to it and says which fit, with each reason tied to a passage of the ad.` |
| Notice | Any refusal of section 6.1, here, above the form, `id="banner"`, `tabindex="-1"` |
| `label.cv-label[for=cv]` | **Your CV, as text** (sans 13, 600), 24 px above |
| `p#cv-hint.cv-hint` | `Up to 15,000 characters, about five pages. No file upload. Write in any language: the answer comes in the CV’s language.` |
| `textarea#cv.cv` | 100% of the column; height 10 lines (`--cv-lines`) + 32 px = 272 px; `resize: vertical`; min 3 lines; padding 16; 1 px `--c-control` border, radius 8; sans 16/1.5; `spellcheck="false"`, `autocomplete="off"`; placeholder `Paste the text of your CV here`; `aria-describedby="cv-hint cv-count"` (plus `cv-error` when shown). **No `maxlength`**: a paste over the limit must arrive whole and be refused in words, not cut in silence |
| `p#cv-count.cv-count` | Hidden under 13,500 characters (90%). From there: `13,620 of 15,000 characters`. Hidden again over the limit, where the error carries the number. Counted as the server counts: `String.length` (UTF-16 code units) of the text as sent, against `MAX_CV_CHARS` (`src/lib/llm/match/redact.ts`); the number in every sentence comes from that constant |
| `p#cv-error.field-error[role=alert]` | PR 7's error line. The box gets `aria-invalid="true"` and a 2 px ink border (padding gives the pixel back). Words in section 6.1. It clears as soon as the text is valid again, without a new submit |
| `div.cv-filters` | `h2`: **Only look at jobs that pass these filters** `(optional)` (sans 13, 600; the bracket 400, muted). Then PR 7's `.chips` row and editor, unchanged. The editor's footer line here: `Filters narrow the jobs your CV is matched against. Nothing is sent until you press Match my CV.` No count line, no toggles outside the editor |
| `div.privacy` | 3 px ink rule at the left, 16 px padding. `h2` **Before you send it** (sans 15, 600), then three paragraphs, each opening with a bold phrase. Words in section 6.1 |
| `div.go` | `button.btn.btn-solid[type=submit]` **Match my CV** (48 px tall), and beside it `p#left`: `3 a day per address · 2 left today`. The button is `aria-describedby="left"` |
| Refused button | When a match cannot start (limit, budget): `aria-disabled="true"`, **not** `disabled`: it stays in the tab order, so a keyboard user finds it and hears why. `--c-surface` fill, muted text, dashed 1 px `--c-control` border, `cursor: not-allowed`. Pressing it starts nothing and moves the focus to the notice |

The CV lives in the page's memory only: not in the address, not in `localStorage` or `sessionStorage`,
not in a cookie, not in the history state (spec §11). "Change the CV or the filters" on a result
returns to the form with the text still in the box because the page was never left.

### 3.9 The wait: `ol.steps`

The form is replaced (same route, no navigation). `main[aria-busy=true]`. The focus moves to the `h1`.

| Part | Spec |
|---|---|
| `h1` | **Matching your CV** |
| `p.lead` | `{n} characters, held in this tab only.` |
| `ol.steps` | 1 px ink rule on top; one `li.step` per step, 12 px padding, 1 px `--c-line` under each. Grid `22px 1fr auto`: the number (mono 13, blue), the name, the state at the right; under them one muted sentence (13 px) |
| `li.step[data-state]` | `done`: name 600, state `done · 0.9 s` (one decimal). `running`: name 600, `aria-current="step"`, a 2 × 22 px blue bar 8 px left of the number (the mark a selected result has), state `running · 6 s` (whole seconds of real elapsed time, updated each second). `waiting`: name 400 muted, state `waiting` |
| What is not there | No bar, no percentage, no spinner, no skeleton of a result, no streamed text. The seconds are the only thing that moves, and they are true |
| `p.removed.machine`, under step 1's sentence | `removed before sending: 1 e-mail address · 1 phone number · 2 links` (the forms of 6.1, "What was removed"). Shown from the moment the counts are known: they are computed before the first call, so the first step event can carry them. Without step events the line is left out here and the result shows it |
| `p.wait-note` | `Usually 8 to 20 seconds in all, and 85 at the very most.` After 20 s in all: **Taking longer than usual.** `Writing the reasons gives up 60 seconds after it started, and the page then shows the jobs without reasons. The whole match takes 85 seconds at the very most.` (After 20 s the running step is always the third: the first two end by 15 + 5.) |
| `p.wait-note` | `Keep this tab open: the result arrives here and is saved nowhere. Meanwhile you can` [`search the jobs in a new tab ↗`](#) `.` (the link has `target="_blank"`) |
| `div.go` | `button.btn.btn-line` **Cancel**, and beside it: `Cancelling stops the wait and brings back the form with your CV. The match still counts as one of today’s 3.` |

The three steps and their sentences:

1. **Reading your CV**: `A small model drafts a short profile and three search phrases. E-mail addresses, phone numbers and links are removed first. It gives up after 15 seconds.`
2. **Searching {N} jobs** (N = jobs in the corpus): `Three searches, by meaning and by words. The 8 closest jobs go to the next step. Each search gives up after 5 seconds.`
3. **Writing the reasons**: `A larger model reads those jobs against your CV. This is the long step. The answer arrives whole, not word by word. It gives up after 60 seconds, and you then get the jobs without reasons.`

**Every time on this screen comes from a constant, never from this file**: 15 = `PROFILE_TIMEOUT_MS`,
5 = `REMOTE_TIMEOUT_MS` (`src/lib/search/client.ts`; the three searches run together), 60 =
`ANSWER_TIMEOUT_MS`, 85 = `MATCH_WORST_CASE_MS` (`src/lib/llm/match/match.ts`), each divided by 1,000.
"Usually 8 to 20 seconds" is the spec's estimate, not a constant; PR 10b's five real runs replace it.

This needs the server to say when a step starts and ends: the route PR adds an `onStep` hook and a
streamed response (section 5.1). **Without those events** the page must not pretend: show the same three
lines as a plain list with no state at all, and one line `{s} s so far`.

**Cancel** aborts the request (`AbortController`), returns to the form with the CV and the chips as
they were, and shows the "Match cancelled." notice (section 6.1) with the focus on it. The server
cannot give the attempt back: the limit counts starts.

### 3.10 The result: its head, and the verdict

| Part | Spec |
|---|---|
| `h1.page-h` (takes the focus) | `{fit} of {n} jobs fit your CV` · `1 of {n} jobs fits your CV` · `None of the {n} jobs fits your CV` · n = 1: `The one job found fits your CV` / `The one job found does not fit your CV`. When the answer was cut off and jobs were not reached (state 27): `{fit} jobs fit your CV; {u} of the {n} were not reached` (`1 job fits`, `No job fits`, `1 of the {n} was not reached`). fit = jobs with a verdict of strong, possible or stretch; n = `jobs.length` |
| `p.lead` | n = 8: `A model read the 8 open jobs closest to your CV{ inside your filters}.` · 2 to 7: `The search found {n} open jobs close to your CV{ inside your filters}, and a model read each.` · 1: `The search found one open job close to your CV{ inside your filters}, and a model read it.` Then always: `Each reason carries a number: open it to read the passage it rests on. A line marked` `uncited` `has no passage behind it.` (`uncited` is the dashed `.tag.tag-none` the lines carry) |
| `p.unfiltered` | Only with filters: `Matched inside: Country Portugal · Seniority Senior` |
| `.notice[role=note]` | **This result is not saved.** `It lives in this tab: reload or leave the page and it is gone. Matching again uses another of today’s 3. Ads open in a new tab.` · why line 1: `2 of 3 left today` (`none of 3 left today`; left out while the count is unknown, 5.1) · why line 2: what was removed, in its short form (6.1) · a `.link` button **Copy the result as text** |
| More `.notice[role=status]`, if any, in this order | "The answer was cut off." (state 27) · "Search by meaning was unavailable for this match." (state 14) |
| `nav.index` | The list of the jobs, below |
| `aside.searchnote.machine` (1180 px up, under the list) | `3 search phrases drafted from your CV` / `199 jobs searched · hybrid · 8 kept, at most 2 per company` (`words only` in place of `hybrid`) / `8 sent to the model · 4 fit · 3 not · 1 without a verdict · 1 not mentioned · 2 not reached` (a part with 0 is left out; the parts always add up to the first number) |

**The list of the jobs: `nav.index`** (`aria-label="The 8 jobs of this result"`). The only place the
whole answer is visible at once. An `ol` with one row per job, each row one link to that job on the
page (`<a href="#job-{jobId}">`, a plain fragment link; the target takes the focus, so `j` / `k` go on
from there, and the browser's Back returns to the list). Left out when the result has one job.

| Part | Spec |
|---|---|
| Rows, in this order | The cards in their order (strong, possible, stretch, then sections without a verdict), then the jobs that are not a fit, then the jobs with no section |
| A card's row | Grid `88px 1fr`, 8 px gap: the verdict tag of the card (`.verdict`, same three looks; **No verdict** for a section that did not parse), then the title (600, underlined), a dot, the company (muted) |
| A plainer row | No box: the label as muted text (**Not a fit** · **Not mentioned** · **Not reached**), the title 400 and underlined, the company muted |
| Long titles | Two lines at most, then an ellipsis (`line-clamp: 2`). The whole title is on the job the row links to, and stays in the link's accessible name |
| Accessible name | `Strong fit: Senior Backend Engineer, Ledger, Quarrylane` (a visually hidden `: ` after the label and `, ` before the company) |
| Size | A row is at least 44 px on a phone; 28 px from 1180 px with a fine pointer, 44 px with a coarse one. 1 px ink rule on top, 1 px `--c-line` under each row |
| Where | In the DOM it is the first child of `.side`, before the margin note. Under 1180 px that puts it under the head, 16 px below the last notice, before the first card. From 1180 px it is in the margin beside the head, with the margin note 16 px under it |

What it costs, measured (`measurements.txt`): 8 rows are 377 px at 360 px, and the first job title of
the ordinary result moves from 456 px to 874 px (the list, plus the two-line "removed" line in the
notice). At 1280 px the list is 281 px in the margin; the margin is then taller than the head, and the
first title moves from 399 px to 520 px. The failed list (3.15) has no such list: its cards are short
and carry no verdict to scan.

**Order.** Jobs with a verdict of strong, possible or stretch are cards, in that order of verdict, and
inside one verdict in the order of `jobs` (the search's rank). A job whose section did not parse
(`assessment.parsed === false`) is a card after them. Jobs the model called `no_fit` go to the first
list of section 3.13, and jobs with no section (`assessment === null`) to the second.

**Verdict tag** `span.verdict`, above the title:

| Verdict | Words | Look |
|---|---|---|
| strong | **Strong fit** | ink fill, `--c-on-ink` text |
| possible | **Possible fit** | 1 px ink border, ink text |
| stretch | **Stretch** | 1 px dashed `--c-control` border, muted text, 500 |
| none: the section did not parse (`parsed: false`) | **No verdict given** | as stretch |

The type has no other case: a parsed section always has one of four verdicts, and `no_fit` has no tag
because it has no card.

Three steps by weight of ink, no colour. The card's accessible name starts with it: `1st: Strong fit:
Senior Backend Engineer, Ledger, Quarrylane`.

### 3.11 A job on the result: `li.card.fit`

PR 7's card grid (`22px 1fr` on a phone; `40px 640px 380px` from 1180 px), `id="job-{jobId}"`,
`tabindex="0"`, `data-result`, the blue bar on the selected one. Inside:

| Slot | Phone | From 1180 px |
|---|---|---|
| `.pos` | the number, blue mono | same, in the 40 px column |
| `.body` | verdict tag, `h2.title`, PR 7's two `.facts` lines (`src/lib/ui/job-facts.ts`, unchanged) | column 2 |
| `aside.note.machine` | under the body, 8 px gap | column 3, row 1, blue rule at its left (PR 7's `.note`) |
| `div.items` | under the note | columns 2 and 3: each line's text in column 2, its sources in column 3 |
| `p.acts` | **View ad ↗** · **Apply ↗** | same |

The note, `aria-label="What the model read of this ad"`, in the machine's voice:

- `read by the model: job facts + 3 of the ad’s 10 passages`: 3 = `excerpts.length`, 10 =
  `job.chunksTotal − 1` (the facts passage is one of the job's chunks, and it is not the ad's).
  Without `chunksTotal`: `job facts + 3 of the ad’s passages`. With no excerpt (`excerpts` is empty: the
  search matched the job on its facts alone): `read by the model: job facts only`
- only when the job has a gap: `a gap may be answered in a passage the model did not read`
- only when the job has a citation: a button **Open all 6 citations** / **Close all 6 citations**
  (`aria-expanded`), 44 px on a phone, 28 px on a desktop with a fine pointer

`div.items`, in this order, each part only if it applies:

1. A `p.facts-only` (PR 7's muted line) on the last job that has a section when the answer was cut off
   (state 27): `The answer was cut off in this section: its last line may stop mid-sentence, and lines
   may be missing.`
2. A `.notice[role=note]` when the job has lines and **none** carries a citation (every line has
   `uncited: true`): **Nothing in this section is tied to the ad.** `The model cited no passage for this
   job. Read these lines as its opinion, and check the ad yourself.`
3. A `p.facts-only` when the job has citations and **all** of them have `includesFacts` with no ad
   block: `Every citation here points at this job’s facts (title, company, location, pay), which this
   site wrote, not at a passage of the ad.`
4. For a section that did not parse (`parsed: false`, state 28), instead of 2 to 7: a
   `.notice[role=note]` **This section could not be split into reasons and gaps.** `The model wrote
   about this job without a verdict line, so its text is shown whole, as written, and its citations were
   dropped. Read it as the model’s opinion, and check the ad yourself.` Then `h3` **The model wrote** and
   one `p.raw` holding `assessment.raw`: sans 15, `white-space: pre-line` (the string has the model's
   own line breaks, its "Reasons:" and its dashes), ending in the `uncited` tag. In the margin beside
   it: `citations dropped: the section has no verdict line`.
5. `h3` **Why it fits** and `reasons` (2 to 4 expected; show what comes).
6. `h3` **What the job asks for that your CV does not show** and `gaps` (1 or 2 expected).
7. `h3` **The model also wrote** and `notes`: every line of the section that is under neither heading
   (a sentence before "Reasons:", text outside the format). The type does not say where in the section
   a note stood, so they all come last.
8. When a parsed section has no line at all: `p.plain` `The model gave a verdict and no reasons for
   this job.`

`h3`: sans 13, 600, muted, 12 px above, 8 px below.

### 3.12 An answer line, its numbers and its sources

`div.item`: 1 px `--c-line` rule on top, 12 px padding. Two parts: the text (`.claim`) and the sources
(`.srcs`). On a phone the sources sit under the text; from 1180 px they sit in the margin beside it,
with the blue rule at their left.

**The text.**

- **The base, and what PR 10a returns: one paragraph per line** (a `MatchLine`), its `spans` in order.
  A reason reads as the model wrote it, the CV fact and the requirement in one sentence or two
  (`#match-result`).
- **The upgrade: a reason with the CV fact apart**, as `dl.pair`: two rows, labels **CV** and **Job**
  (13 px, 600, muted; column `auto 1fr`, 12 px gap). The CV row is the CV fact; the Job row is what the
  model says the job asks or offers. The label is "Job", not "Ad", because the passage behind it may be
  this site's facts. It needs a field the type does not have (a labelled-line convention PR 10b tries on
  its five real runs, 5.1). Build the paragraph; add the pair when the field exists (`#match-pairs`).
  A line the server could not split stays a paragraph, so the two can share one list.
- After each cited span, its number: `span.cn`, with a visually hidden "citation " before the digit.
  **The number is not a control**; a 44 px target cannot sit inside a sentence.
- A line with `uncited: true` ends in the dashed tag `uncited`. A line may mix: cited spans carry
  numbers, the rest carries nothing, and the tag appears only when the whole line has none.
- No `lang` attribute on model text: the answer's language is not returned (5.1).

**Numbering.** Per job, per passage, in order of first appearance, starting at 1. A passage is the
facts sentence, or one `chunkId`. The same passage has the same number everywhere in that job, even
when two lines cite different sentences of it. A job has at most four passages the model could cite
(the facts and three of the ad), so numbers run 1 to 4. They do not run on from job to job. A citation
of another job's ad (below) takes the next number, per job and passage it points at.

**The sources.** One row per passage the line cites (a citation's `blocks` grouped by passage), each a
`button.src-btn.machine` (`aria-expanded`, `aria-controls`), 44 px tall on a phone, 28 px in the margin
(44 with a coarse pointer): the number, then where it is from, then a chevron. **The closed row is the
same whatever the size of the citation.**

| The cited block is | Row | Opened |
|---|---|---|
| A passage of the ad (`kind: "ad"`), with a section | `1` `“You’ll need”` | `blockquote.cited`, below; caption `From the ad, under “You’ll need”` |
| A passage of the ad, `section: ""` | `2` `the top of the ad` | the same; caption `From the top of the ad` |
| The job's facts (`kind: "facts"`; handoff 07, section 0, item 8) | `3` `job facts, written by this site` | `div.cited.cited-facts` (**not** a `blockquote`): `block.text` whole, in the sans, 13 px, never marked; caption `Written by this site from the job’s fields: title, company, location, workplace, pay. Not the employer’s wording.` |
| A passage of **another job's** ad (`sameJobAsSection: false`) | `4` `another job’s ad: {that job's title, cut at 40}` | `blockquote.cited`; caption `From a different job’s ad: {title}, {company}. Not this job’s ad.` |
| Nothing (uncited line), desktop only | `no passage cited for this line` (text, not a button) | |

The row carries no "passage 6 of 11": the search's chunks have no position (5.1). When PR 6b's list
gives one, the row becomes `“You’ll need” · passage 6 of 11` with no other change.

**The opened passage, in its two forms.** The passage shown is always the whole passage the model was
given: `excerpts[]` found by the block's `chunkId` (or `block.text` when the block is the passage). In
the serif, `white-space: pre-line` so the ad's list lines stay lines, a 1 px `--c-control` rule at its
left, 16 px padding, rising in 140 ms.

| The citation covers | Opened | Caption |
|---|---|---|
| The whole passage (today: PR 10a sends one block per passage, and a citation names whole blocks) | The passage, nothing marked (`#match-cited`) | `From the ad, under “You’ll need”` |
| Part of the passage (if PR 10b sends one block per sentence: `block.text` is shorter than the passage) | The whole passage, with each cited block's text inside a `<mark>`: `--c-tint` behind it and the 2 px blue underline of Design 07's `mark` (`#match-sentences`). The rest of the passage stays, unmarked: the context is part of the proof | `From the ad, under “You’ll need”. The model cited the marked part.` |

Where the mark goes: if PR 10b cuts passages into sentences, a cited block should say where it sits in
its passage (a start and an end, 5.1). Without that, the page finds `block.text` in the passage's text
(the first exact match); if it is not found, it shows `block.text` alone, in the first form, and never
guesses. A passage with a single block, or every block cited, is shown in the first form. Several
cited sentences of one passage are one row and several marks. A `<mark>` is not announced by every
screen reader, which is why the caption says it.

A passage is up to 1,500 characters (median 627): about 24 lines in the margin, 30 on a phone. Never an
excerpt. Closed by default: the page's length must not depend on the model.

**Links out.** "View ad" and "Apply" on this page only: `target="_blank"`, `rel="noopener
noreferrer"`, and an accessible name that says so (`View ad: {title} (opens in a new tab)`). The same
`https:` check as PR 7 before a URL reaches `href`.

**Leaving.** While a match is running or a result (or the failed list) is on screen, the page listens
for `beforeunload` and asks the browser to confirm. Links inside the site on that page are plain
`<a href>` navigations (not client-side transitions), so the one guard covers them.

**Copy the result as text** copies, as plain text: the heading, then per job the verdict, title,
company, the ad's URL, each line with its numbers, and under the job the cited passages by number.
After it: a polite status `Copied.` It is the only way to keep a result, and it leaves the site through
the visitor's own hands.

### 3.13 Jobs that are not a fit: `section.rest`

After the cards, two lists, each 32 px above and each only if it has a job. A row is a
`li.rest-item#job-{jobId}` (`tabindex="-1"`, so the list at the top can move the focus to it), 1 px
`--c-line` rule above: **title** · company, a "View ad ↗" link at the right (wraps under on a phone).

1. **Jobs the model called not a fit** (`verdict: "no_fit"`). `h2` **Read by the model, not a fit**
   (when there is no card: **What the model wrote about each**), and `One line each, as the model wrote
   it.` Under each row, the section's `notes` as answer lines of section 3.12 (number and source row,
   or the `uncited` tag).
2. **Jobs with no section in the answer** (`assessment: null`). `h2` **No answer for these {k} jobs**
   (`for this job`). Under it one of: `Sent to the model, but its answer has no section for them.` ·
   when the answer was cut off, `Sent to the model, but the answer was cut off before it reached them.`
   · when both kinds are present, `Sent to the model, with no section in its answer: skipped, or after
   the point where the answer was cut off.` Under each row one machine line: `the model wrote nothing
   about this job`, or `the answer was cut off before the model reached this job`.

Which of the two machine lines: the model writes its sections in the order the jobs were sent
(`jobs` order). When `answer.truncated` is true, a job with no section that comes **after** the last
job that has one was not reached; a job with no section before that point was skipped. When
`truncated` is false, every job with no section was skipped.

### 3.14 The closing block: `div.answered`

1 px ink rule on top, 32 px above. Three sentences, one or two machine lines and two buttons:

- `Reasons written by` `claude-opus-5-5` `in 14.2 seconds.` (`answer.answeredBy`.) With a fallback
  (`answer.declined` is not empty): `Reasons written by` `claude-opus-5` `after` `claude-opus-5-5`
  `declined to answer. 19.6 seconds in all.` Two declined: `after {a} and {b} declined to answer`.
  Model ids in mono, as the API names them. The fallback models of the answer model are
  `FALLBACK_TARGETS` in `src/lib/llm/budget.ts` (`claude-opus-5`, `claude-opus-4-8`; unverified until
  PR 10b). Without the time (5.1): the sentence ends at the model, or at "declined to answer."
- What was removed, in its long form (6.1).
- `Your CV was not stored: not its text, not the profile drafted from it, not this result.`
- `p.machine`: `2 model calls · $0.0943, paid by this site` (`spend.calls.length`, `spend.totalUsd` to
  four decimals). When any call has `costIsWorstCase`: `2 model calls · at most $0.4154, paid by this
  site · booked at the worst case: the model that answered has no price in this site’s table`.
- `p.machine`, only when a count is above 0: `dropped from the answer: 2 citations that matched nothing
  this site sent · 1 section for a job not sent, or sent once and answered twice`
  (`answer.droppedCitations`, `answer.droppedSections`; each part only when its count is above 0). The
  text a dropped citation sat on stays, and reads as uncited. Which citations and which sections is
  PR 15b's panel.
- `button.btn.btn-line` **Change the CV or the filters** (back to the form, CV in the box) and
  **Copy the result as text**.

### 3.15 When the reasons could not be written

Spec §9's failure path: `status: "matched"` with `answer.ok === false`. The page is PR 7's result list
with a notice above it:

- `h1` **{n} jobs close to your CV, without reasons** (n = `jobs.length`; 1: **1 job close to your CV,
  without reasons**)
- `.notice[role=alert]`: states 11 to 13, 25 and 26 of section 6.1 by `answer.failure.reason`, its
  reason line, then what was removed in its short form. Then **Match again** (outline) and beside it
  `Uses 1 of your 2 left today. Your CV is still held in this tab.` (count unknown: `Uses another of
  today’s 3. …`). When the budget stopped the answer (state 25) there is no button: a new match would
  be refused, and the notice says until when.
- `ol.results`: PR 7's card as it is (title, facts lines, the quote under handoff 07's facts rule,
  "View ad", "Apply"), no verdict. Its note is one line: `1st closest of 8 to your search phrases`
  (`rank`, `jobs.length`). The quote is `excerpts[0]`, the best passage of the ad that was sent, cut by
  PR 7's excerpt rule, with no underlined words (there is no single query to underline). When
  `excerpts` is empty: PR 7's line `Matched on this job’s facts (title, company, location, pay), not on
  a passage of the ad.`
- Closing block: `No reasons were written.` · what was removed, long form · `Your CV was not stored:
  not its text, not the profile drafted from it.` · the `spend` machine line (one call when the answer
  timed out, errored or was never asked; two when the model answered with a refusal or with something
  unusable) · **Change the CV or the filters**.
- No list of jobs at the top (3.10).

---

## 4. Screens and addresses

Nothing is sticky or fixed (measured). Every screen is: skip link, `header`, `main#main`, `footer`.

| Screen | Mock views | Address |
|---|---|---|
| Home with the links | `#home` | `/` |
| Match form | `#match`, `#match-filled`, `#match-near`, `#match-over`, `#match-empty`, `#match-cancelled`, the refusals `#match-limit-ip`, `#match-limit-site`, `#match-budget-day`, `#match-budget-month`, `#match-counter`, and the failures that come back to the form: `#match-profile-refused`, `#match-profile-timeout`, `#match-profile-error`, `#match-profile-invalid`, `#match-internal`, `#match-search-down`, `#match-no-jobs` | `/match` or `/match?f=<filters>` |
| The wait | `#match-progress`, `#match-progress-slow` | `/match`, unchanged |
| The result | `#match-result` (reasons as paragraphs, whole-passage citations: what PR 10a returns), `#match-cited`, `#match-sentences` (citations of a sentence, opened), `#match-pairs` (reasons as CV / Job pairs), `#match-cut` (the answer cut off, a section that did not parse, dropped counts), `#match-pt` (a Portuguese CV, 3 jobs, a fallback model, nothing removed), `#match-worst` (8 jobs × 4 reasons × 2 gaps and one odd value per job), `#match-one`, `#match-none-fit`, `#match-words-only` | `/match`, unchanged |
| Reasons failed | `#match-failed`, `#match-failed-timeout`, `#match-failed-error`, `#match-failed-invalid`, `#match-failed-budget` | `/match`, unchanged |
| Parsed search | `#parsed`, `#parsed-explain`, `#parsed-cached`, `#parsed-edited`, `#parsed-stress`, `#parse-loading` | `/search?q=…` |
| Parse degraded | `#parse-failed`, `#parse-paused`, `#parse-budget`, `#parse-both` | `/search?q=…` |

**`/match`.** One route for form, wait and result: the address never changes, so Back leaves the page
(and the guard asks), and Reload returns to an empty form. `f` uses PR 7's format and may be present
on arrival (a link from a search could carry its filters; not designed here). The CV is never in the
address.

**`/search`, from PR 9.**

| Address | Meaning |
|---|---|
| `/search?q=<sentence>` | Read the sentence with the model, then search with the filters it returned and `semanticQuery`/`keywords` as the search needs them. A reload reads the cache: no call, no cost, not counted against the parse limit (PR 9a) |
| `/search?q=<query>&f=<filters>` | Filters set by hand. **No model is called.** PR 7's behaviour exactly. `f=` (present, empty) means "by hand, no filter on" |
| Submitting the search box | Pushes `/search?q=…` **without** `f`: a new sentence is read afresh |
| The first change by hand after a reading (a chip, the editor, "Clear", a toggle) | Replaces the address with `q` unchanged and `f` = the filters now on |

This differs from Design 07's "No `f` when no filter is on" in one case: all filters switched off by
hand is `f=`, not no `f`. Without that, switching the last model-set chip off would read the sentence
again and switch it back on.

---

## 5. The data contract

### 5.1 The match: `MatchOutcome` (PR 10a, merged; `src/lib/llm/match/match.ts`)

The page switches on `status`, then on `step` or `answer.ok`, then on the failure's `reason`. When it
knows the case it never shows `message`: the words are section 6.1's. `MESSAGES` in `match.ts` and
`cvMatchMessage` in `src/lib/limits/messages.ts` have shorter words today; section 6.1's replace them
there, as PR 7 did for the search limit, so each string has one source. `message` is what the page shows
for a case it does not know.

**Which screen**

| `status` | And | Screen | States (6.1) |
|---|---|---|---|
| `refused` | `refusal.reason`: `cv_empty`, `cv_too_long` | The form, error under the box | 1, 2 |
| `refused` | `rate_limited` (`scope` ip or global), `budget_exhausted` (`period` day or month), `unavailable` (`cause` database or config), `call_exceeds_budget` | The form, notice | 3 to 7 |
| `failed` | `step: "profile"`; `failure.reason`: `model_refused`, `timeout`, `api_error`, `invalid_output` | The form, notice | 24 |
| `failed` | `step: "search"`; `failure.reason`: `unavailable`, `invalid_input` | The form, notice | 9 |
| `failed` | `step: "internal"` | The form, notice | 30 |
| `no_jobs` | | The form, notice | 10 |
| `matched` | `answer.ok: false`; `answer.failure.reason`: `model_refused`, `timeout`, `api_error`, `invalid_output`, `not_allowed` | The failed list (3.15) | 11, 12, 13, 26, 25 |
| `matched` | `answer.ok: true` | The result | 14 to 22, 27 to 29, 31 to 33 |

**Fields that exist, and where they show**

| Field | Shows as |
|---|---|
| `jobs[]` (`MatchedJob`, up to 8, in the search's fused order) | Cards, the two lists under them, the list at the top, the failed list |
| `jobs[].job` (the search's `JobCard`) | Title, PR 7's facts lines (`src/lib/ui/job-facts.ts`), "View ad" (`jobUrl`), "Apply" (`applyUrl`), `chunksTotal` for the note, `jobId` for the fragment |
| `jobs[].rank` | The failed list's number and note (`1st closest of 8`). On the result the cards are numbered in their own order (by verdict), not by `rank` |
| `jobs[].excerpts[]` (`{ chunkId, section, text }`, 0 to 3, best first) | The note's "3 of the ad’s …"; the passage an opened citation shows (found by `chunkId`); the failed list's quote (`excerpts[0]`) |
| `jobs[].facts` | The facts passage, opened. Never as the ad's words |
| `jobs[].assessment` | `null`: no section, the second list of 3.13. `parsed: false`: `raw`, state 28. Otherwise the rows below |
| `assessment.verdict` (`strong`, `possible`, `stretch`, `no_fit`) | The tag, the order, card or list |
| `assessment.reasons[]`, `gaps[]`, `notes[]` (each a `MatchLine`) | "Why it fits", "What the job asks for that your CV does not show", "The model also wrote"; for `no_fit`, the line under the row |
| `MatchLine.spans[]` (`{ text, citations[] }`), `MatchLine.uncited` | The paragraph, with a number after each cited span; the `uncited` tag |
| `MatchCitation.blocks[]` (`kind: "ad"` with `chunkId`, `section`, `text`; `kind: "facts"` with `text`) | One source row per passage; opened as 3.12 says |
| `MatchCitation.includesFacts` | The sans face and "written by this site" for that block; the in-job line when every citation is the facts alone (state 19) |
| `MatchCitation.sameJobAsSection`, `jobId` | `false`: the row and its caption say "another job’s ad" (state 29); `jobId` finds that job's title and company |
| `MatchCitation.citedText` | "Copy the result as text" only. The page shows the passage from `excerpts`, not this string |
| `answer.answeredBy`, `answer.declined[]` (`{ model, category }`) | The closing sentence (state 22) |
| `answer.truncated` | State 27: the notice, the heading, the "not reached" rows, the line in the last section |
| `answer.droppedSections`, `answer.droppedCitations` | One machine line in the closing block (state 32) |
| `answer.failure` (`AnswerFailure`), when `answer.ok` is false | The failed list's notice and its reason line |
| `removed` (`{ emails, phones, links }`; on every outcome except `refused` and `internal`) | State 31: the wait's first step, the notice at the top, the closing block, the failure notices |
| `searchMode` (`{ used: "hybrid" }`, or `{ used: "words_only", reason }`) | The margin note's second line; state 14 and its reason line |
| `spend` (`calls[]` with `model`, `costUsd`, `costIsWorstCase`; `totalUsd`) | One machine line in the closing block (3.14) |
| `refusal` (PR 8's `Refusal`, or the CV guard's) | States 1 to 7 |
| `profile`, `profileDropped`, `jobs[].queryRanks` | Not shown in PR 10. They are PR 15b's panel |

**What the screens use that the outcome does not carry.** The first column is this file's name for it;
the second is the CTO's answer in review round 1; the third is what the page shows meanwhile, which is
what PR 10's UI builds first.

| Needed | Status | Without it |
|---|---|---|
| The CV fact of a reason, apart from the requirement (`cvFact`) | Not in 10a. PR 10b tries a labelled-line convention on its five real runs and reports how often it parses | Each reason as one paragraph: the base of 3.12 |
| A citation of a sentence | The API cites whole blocks, and 10a sends one block per passage. PR 10b tries one block per sentence. If it does, a cited block should also say where it sits in its passage (start and end), so the mark needs no string search | The whole passage, unmarked (3.12, first form) |
| A passage's position in its ad (`position`) | Does not exist; `chunksTotal` does. PR 6b's list adds it | The source row is the section alone |
| How long the answer took (`answer.ms`), and step events | The route PR adds an `onStep` hook and a streamed response | The closing sentence without the time; the wait as the plain list of 3.9 |
| What was removed, during the wait | With the first step event: the counts are known before the first call | No line in the wait; the result and the notices show it |
| Matches left for this address (`limit`) | The limiter answers yes or no today. The route PR adds a read-only availability call (matches left, budget state) for the form's first load, and the count on each response | `3 a day per address`, and every sentence that carries a number drops it (6.1) |
| Whether the attempt counted (`counted`) | Derived by the route from the outcome. Today a budget refusal at the first call lands after the day's match is taken; the route PR moves the budget check before it, so states 5 and 6 say "did not use one of your matches" as written | The page applies 6.1's "Counts?" column from `status` |
| The answer's language (`lang`) | Not returned: the prompt asks for the CV's language and no tag comes back | No `lang` attribute anywhere on the result |
| The id of a model that gave no response (the answer on `timeout`, `api_error`, `not_allowed`; the profile on any failure) | Not in the outcome: `spend.calls` holds only calls that returned. The route knows both (`answerModelFrom(env)`, `PROFILE_MODEL`) | The reason line starts `the answer model ·` or `the first model ·` in place of the id |
| How many jobs were searched (`199 jobs searched`, "Searching 199 jobs") | Not in the outcome. The page can read the corpus count as the home page does (PR 5e) | The margin line starts at `hybrid ·`; step 2 is **Searching the jobs** |

Two things I could not check without a real run, for PR 10b to confirm: that a `no_fit` section's one
line lands in `notes` (it is not a bullet under "Reasons:", so `assess` should put it there), and how
often the model writes a sentence before "Reasons:" (it lands in `notes` too, and so at the end of the
card).

### 5.2 The parse (PR 9a, merged): `ParseQueryResult` in `src/lib/llm/parse/parse-query.ts`

| Screen part | Field |
|---|---|
| Chips, model-set | `P.filters` (the search's `Filters`), when `P.ok` |
| "Not filtered: …" | `P.notFilterable` (up to 20 entries of up to 200 characters) |
| "n values … were dropped", the panel's `dropped` row | `P.dropped` (`field: value (why)` strings) |
| The panel's "searched as" | `P.semanticQuery`; the JSON also shows `P.keywords` |
| "read by … / from the cache" | `P.source` (`"model" \| "cache"`), `P.model` |
| Cost | `P.call.costUsd` (`null` on a cache hit) |
| Which notice, which reason | `P.failure` when `!P.ok` (section 6.2 maps each `reason`); `P.failure.refusal` for limits and budget |

What the screens need and the type lacks:

| | Missing | Meanwhile |
|---|---|---|
| P1 | Tokens in and out of the parse call (`P.call` has `usageId` and `costUsd` only) | The machine lines read `claude-haiku-5-5 · $0.00015`, without the tokens |
| P2 | How long the parse took | The page times `parseQuery` itself; that is the `parse` row |
| P3 | Which words of the sentence became which filter | Not designed: the legend explains the square, the panel lists the reading |
| P4 | The model's answer before validation | Not shown: the panel says "after validation" and lists `dropped` |
| P5 | A search request field for `semanticQuery` and `keywords` (the search takes `query` only, as far as I found) | The search runs on the visitor's whole sentence; the panel's "searched as" row is left out until the search can take them. **Review round 1:** the CTO settles this with the AI engineer before PR 9's UI is briefed; the "searched as" row stays in the design |

`describeRefusal("search_parse", …)` in `src/lib/limits/messages.ts` has shorter words today. This
file's words (section 6.2) replace them there, as PR 7 did for the search limit, so each string has one
source. The same holds for the match (5.1).

---

## 6. Every state, and its exact words

`{…}` is a value. Times are UTC, as PR 7's; the "in 9 h 12 min" part is computed in the browser from
the refusal's date and left out when the clock cannot be trusted (negative or over 31 days).

### 6.1 The match

**The form's fixed words**

| Slot | Words |
|---|---|
| Privacy, 1 | **Where it goes.** To Anthropic, whose models read it twice. Three search phrases drafted from it go to Voyage AI. |
| Privacy, 2 | **What is removed first.** E-mail addresses, phone numbers and links, and the result says how many of each. Not your name or street address: delete those yourself if you prefer. |
| Privacy, 3 | **What is stored: nothing of the CV.** Not its text, not the result. Only counters (tokens, cost, time) and a scramble of your network address that changes daily, for the limit. The result lives in this tab: a reload loses it. |
| Beside the button | `3 a day per address · {n} left today` · none left: `3 a day per address · none left today. Back at 00:00 UTC.` · count unknown: `3 a day per address` |

**What was removed** (state 31). `removed` is on every outcome except `refused` and `step: "internal"`.

| Form | A count above 0 | All three 0 |
|---|---|---|
| Short, a machine line | `removed before sending: 1 e-mail address · 1 phone number · 2 links` | `removed before sending: nothing. No e-mail address, phone number or link was found` |
| Long, a sentence | `Removed before your CV was sent: 1 e-mail address, 1 phone number and 2 links. Everything else went as you wrote it, your name included.` | `Nothing was removed before your CV was sent: no e-mail address, phone number or link was found in it. That is not a check for personal details: your name, and anything written in a way the patterns miss, went as you wrote it.` |

A part with 0 is left out; the order is e-mail addresses, phone numbers, links; one is `1 link`, more
are `2 links`. The zero case is said in full on purpose: "nothing was removed" must not read as "nothing
personal is in it". Where each form shows:

| Screen | Form |
|---|---|
| The wait, under step 1 (only with step events, 3.9) | Short |
| The result: the "not saved" notice | Short |
| The result and the failed list: the closing block | Long |
| The failed list's notice; the notices of states 9, 10 and 24 | Short, as a second reason line |
| States 1 to 8 and 30 | Nothing: the outcome has no `removed` |

**States.** Every one is named on the page by its heading. "Counts?" is whether the attempt used one
of the day's three. The rule is the code's, and the CTO has decided it stays (section 9, decision 6):
the day's match is taken after the CV is checked and before the first model call, nothing runs ahead
of it, and it is kept whatever happens next. `{n} left today` at the end of a reason line is left out
while the count is unknown (5.1).

**2026-12-22 (PR 5z):** the "kept whatever happens next" rule, and "Counts?" and the wording of states 5 to 9, 24 and 30, are superseded where they differ: see `docs/spec.md` §11 for what counts, and `src/lib/llm/match/words.ts` for the words.

| # | State (`status`, and what selects it) | Where | Heading | Sentence | Reason line (machine) | Action | Counts? |
|---|---|---|---|---|---|---|---|
| 1 | Empty CV (`refused`, `cv_empty`) | error under the box, focus in the box | | `Paste your CV first: there is nothing to match yet.` | | | No: checked in the browser, and again by the server before the limit |
| 2 | Over 15,000 (`refused`, `cv_too_long`) | error under the box, shown while typing, not only on submit | | `{n} characters: {n − 15,000} over the limit of 15,000. Shorten it and match again.` | | | No |
| 3 | This address used its 3 (`rate_limited`, `scope: "ip"`) | notice over the form; button refused | **Today’s matches are used up for this address.** | `Each address gets 3 matches a day, because a match costs about $0.10 and this site runs on a fixed budget. Search still works.` | `3 of 3 used · back at 00:00 UTC, in 9 h 12 min` (from `retryAt`) | | No: nothing started |
| 4 | The site used its 30 (`rate_limited`, `scope: "global"`) | same | **Today’s matches are used up for everyone.** | `The site runs 30 matches a day in all, because a match costs about $0.10 and this site runs on a fixed budget. You did nothing wrong, and this did not use one of yours. Search still works.` | `30 of 30 used across all visitors · back at 00:00 UTC, in 9 h 12 min` | | No |
| 5 | Daily budget spent (`budget_exhausted`, `period: "day"`) | same | **Matching is paused until tomorrow.** | `Today’s budget for model calls is spent. This did not use one of your matches. Search still works, with filters set by hand.` | `$2 a day · back at 00:00 UTC, in 9 h 12 min` (from `resetsAt`) | | No, once the route PR checks the budget before the limit. Today the refusal comes from the first call, after the day's match is taken: until that PR, leave the second sentence out |
| 6 | Monthly budget spent (`budget_exhausted`, `period: "month"`) | same | **Matching is paused until {1 January}.** | `This month’s budget for model calls is spent. This did not use one of your matches. Search still works, with filters set by hand.` | `$40 a month · back on 2027-01-01 at 00:00 UTC` | | As state 5 |
| 7 | The limits could not be checked (`unavailable`, `call_exceeds_budget`) | notice; button stays usable | **Matching is unavailable right now.** | By case, below | By case, below | Try again | Below |
| 8 | Cancelled by the visitor (no outcome: the page stopped waiting) | notice (`role=status`), form with the CV | **Match cancelled.** | `Your CV is still in the box. The cancelled match counted as one of today’s 3: the limit counts starts, not answers.` | `{used} of 3 used · {n} left today` | | Yes |
| 9 | Search unavailable (`failed`, `step: "search"`) | notice, form with the CV | **The match could not run: search is unavailable.** | `The search service gave no usable answer, so there were no jobs to read your CV against. The first model had already read your CV, so this attempt counted as one of today’s 3. Your CV is still in the box.` | `search: unavailable · 3 searches, none retried · {n} left today` · with `failure.reason: "invalid_input"`: `search: the request was refused as malformed · a fault in this site or in the filters · {n} left today`, and the sentence ends `… If filters are on, switch them off before you match again.` | Try again | **Yes**, and the sentence says so |
| 10 | No job found inside the filters (`no_jobs`) | notice, form with the CV and the chips | **No open job matched your CV inside these filters.** No filter on: **No open job matched your CV.** | `The three searches drafted from your CV found nothing inside these filters, so there was nothing for the second model to read. The first model had already read your CV, so this attempt counted as one of today’s 3. Switch a filter off and match again.` No filter on: `The three searches drafted from your CV found no job, so there was nothing for the second model to read. The first model had already read your CV, so this attempt counted as one of today’s 3.` With `searchMode.used: "words_only"`, add: `Search by meaning was unavailable, so the jobs were looked for by word matching only.` | `0 jobs found by 3 searches · hybrid · {n} left today` (`words only` in place of `hybrid`) | One outline button per chip that is on: **Switch off “{label}”** | **Yes**, and the sentence says so |
| 11 | The answer model refused (`matched`, `answer.failure.reason: "model_refused"`) | the failed list (3.15) | **Couldn’t write the reasons this time.** | `The search found the {n} jobs closest to your CV, but the model declined to answer. They are listed below with the passage that matched best. Nothing was retried, and this attempt counted as one of today’s 3.` | `{model} declined · stop_reason “refusal”`, then ` · category {category}` when `failure.category` is not null. `{model}` is the last `cv_answer` call of `spend.calls` | Match again | Yes |
| 12 | The answer model timed out (`timeout`) | same | same | `… but the model did not answer within 60 seconds. …` | `{model} · no answer after 60 s · the request was stopped` | Match again | Yes |
| 13 | The answer model's API errored (`api_error`) | same | same | `… but the model’s API answered with an error. …` | `{model} · API error, status {status}` (`status: null`: `{model} · the connection failed`) | Match again | Yes |
| 14 | Search by meaning unavailable (`matched`, `searchMode.used: "words_only"`) | notice on the result, after the cut-off notice if both | **Search by meaning was unavailable for this match.** | `The jobs below were found by word matching on the three search phrases, so a job that says it in other words may be missing. The reasons are still read from each ad.` | `searchMode.reason` `embedder-failed`: `The embedding provider failed on at least one of the three searches.` · `no-embedder`: `No embedding provider is set up on this deployment.` | none: a new match costs one of the three | Yes |
| 15 | Fewer than 8 jobs | the result | The heading and lead count what there is (3.10) | | | | Yes |
| 16 | One job | the result, no list at the top | `The one job found fits your CV` / `… does not fit your CV` | | | | Yes |
| 17 | No job fits | the result: no cards, the first list of 3.13 under **What the model wrote about each** | `None of the {n} jobs fits your CV` | | | | Yes |
| 18 | A job with no cited line (every line `uncited`) | in the job | **Nothing in this section is tied to the ad.** | `The model cited no passage for this job. Read these lines as its opinion, and check the ad yourself.` | | | |
| 19 | A job whose citations are all the facts passage | in the job | | `Every citation here points at this job’s facts (title, company, location, pay), which this site wrote, not at a passage of the ad.` | | | |
| 20 | A job with a verdict and no lines | in the job | | `The model gave a verdict and no reasons for this job.` | | | |
| 21 | A job the answer skipped (`assessment: null`, answer not cut off, or cut off after it) | the second list of 3.13 | **No answer for this job** / **for these {k} jobs** | `Sent to the model, but its answer has no section for it.` / `for them.` | `the model wrote nothing about this job` | | |
| 22 | A fallback model answered (`answer.declined` not empty) | closing block | | `Reasons written by {answeredBy} after {declined} declined to answer. {s} seconds in all.` Two: `after {a} and {b} declined to answer` | | | |
| 23 | Slow (over 20 s in all) | the wait | **Taking longer than usual.** | `Writing the reasons gives up 60 seconds after it started, and the page then shows the jobs without reasons. The whole match takes 85 seconds at the very most.` | | | |
| 24 | The CV could not be read (`failed`, `step: "profile"`) | notice, form with the CV | **Your CV could not be read this time.** | `The match stops at its first step, where a small model drafts a profile and three search phrases from your CV: {what}. No jobs were searched. Your CV is still in the box. This attempt counted as one of today’s 3.` `{what}` by case, below | By case, below | By case | **Yes** |
| 25 | Reasons not written: the budget ran out between the two calls (`matched`, `answer.failure.reason: "not_allowed"`) | the failed list | **Couldn’t write the reasons this time.** | `… but today’s budget for model calls ran out before the second model could be asked. …` Then, in place of the button: `Matching is paused until tomorrow, so a new match cannot start now. Search still works, with filters set by hand.` Other refusals below | `$2 a day spent · the second model was not called · matching is back at 00:00 UTC, in 9 h 12 min` | **None**: a new match would be refused | Yes |
| 26 | Reasons not written: the answer could not be used (`invalid_output`) | the failed list | same | `… but the model’s answer could not be used. …` | `{model} · the answer held no text` (`detail: "no_text"`) · `{model} · the answer stopped in a way this site does not handle` (`unexpected_stop`) | Match again | Yes |
| 27 | The answer was cut off (`answer.truncated`) | notice on the result (`role=status`), first after "not saved"; the heading (3.10); one line in the last section written (3.11); the "not reached" rows (3.13) | **The answer was cut off.** | `The model reached its output limit before it finished. It did not get to the last {u} jobs, and the last section it wrote may stop mid-sentence. Matching again uses another of today’s 3, and may be cut off again.` One: `the last job`. None unreached: `… before it finished. The last section it wrote may stop mid-sentence. …` | `stopped at the output limit of 8,000 tokens · stop_reason “max_tokens”` (8,000 = `ANSWER_MAX_TOKENS`) | none | Yes |
| 28 | A section that did not parse (`assessment.parsed === false`) | in the job, a card after the cards with a verdict | **This section could not be split into reasons and gaps.** Tag: **No verdict given** | `The model wrote about this job without a verdict line, so its text is shown whole, as written, and its citations were dropped. Read it as the model’s opinion, and check the ad yourself.` Then **The model wrote** and `raw`, whole, with the `uncited` tag | margin: `citations dropped: the section has no verdict line` | | |
| 29 | A citation of another job's ad (`sameJobAsSection: false`) | the source row and its caption | | Caption: `From a different job’s ad: {title}, {company}. Not this job’s ad.` | Row: `another job’s ad: {title, cut at 40}` | | |
| 30 | A fault of ours (`failed`, `step: "internal"`) | notice, form with the CV | **Something went wrong on our side.** | `The match stopped on a fault in this site, not because of your CV. Your CV is still in the box, and nothing of it was stored. This site cannot tell from here whether the attempt counted as one of today’s 3, so the number beside the button was read again.` Without the availability call (5.1) the last sentence is `This site cannot tell from here whether the attempt counted as one of today’s 3.` | `internal error · no detail is available` | Try again | **Unknown**: the fault can be before or after the day's match is taken. The page says so |
| 31 | What was removed (`removed`) | above | | The two forms above | | | |
| 32 | Sections and citations the parser dropped (`answer.droppedSections`, `answer.droppedCitations` above 0) | closing block, one machine line | | | `dropped from the answer: 2 citations that matched nothing this site sent · 1 section for a job not sent, or sent once and answered twice` (each part only when its count is above 0; `1 citation`, `2 sections`) | | |
| 33 | A job read on its facts alone (`excerpts` is empty) | the job's note | | | `read by the model: job facts only` | | |

**State 7, by refusal.** Nothing was sent anywhere in any of them, and the sentence says so.

| `refusal` | Sentence | Reason line | Counts? |
|---|---|---|---|
| `unavailable`, `cause: "database"` | `The counter that enforces the limits could not be reached, so no match can start. Nothing was sent anywhere. Search still works.` | `limits unreachable · no model was called` | No when the limiter refused. Today **yes** when the ledger failed at the first call, after the day's match was taken, and the outcome does not tell the two apart: the page says nothing about counting here and reads the number beside the button again |
| `unavailable`, `cause: "config"` | `This deployment is not set up to run matches, so none can start. Nothing was sent anywhere, and this did not use one of your matches. Search still works.` No "Try again": it cannot help | `not configured · no model was called` | No: checked before the limit |
| `call_exceeds_budget` | `One model call of this match would cost more than this site’s budget allows for a single call. That is a fault in this site, not in your CV. Nothing was sent anywhere. Search still works.` No "Try again" | `call refused: worst case ${worstCaseUsd} is over the cap` | As state 5 |

Only the first row is drawn (`#match-counter`). The same holds for states 9 and 10: the mock draws
their first form (`#match-search-down`, `#match-no-jobs`), and the `invalid_input`, no-filter and
words-only variants exist as words in this table only.

`cvMatchMessage` answers `call_exceeds_budget` with "This CV is too long to match. Try a shorter one."
`refusal.ts` calls the same case "a bug in the caller", and a CV is already capped at 15,000
characters, so a shorter one would not help. Section 9, new question B.

**State 24, by `failure`.** The heading and the frame of the sentence are the same.

| `failure.reason` | `{what}` | Reason line | Action |
|---|---|---|---|
| `model_refused` | `the model declined to read it`, and after the last sentence: `The same text is likely to be declined again.` | `{model} declined · stop_reason “refusal” · {n} left today` (` · category {category}` when not null) | None |
| `timeout` | `the model did not answer within 15 seconds` | `{model} · no answer after 15 s · the request was stopped · {n} left today` | Try again |
| `api_error` | `the model’s API answered with an error` | `{model} · API error, status {status} · {n} left today` (`status: null`: `the connection failed`) | Try again |
| `invalid_output` | `the model’s answer could not be used` | `{model} · answer not usable: {detail} · {n} left today`. `detail`: `truncated` → `cut off at its output limit` · `unexpected_stop` → `stopped in a way this site does not handle` · `no_text` → `it held no text` · `not_json` → `not the expected format` · `schema` → `not the expected fields` | Try again |

`{model}` is `claude-haiku-5-5` (`PROFILE_MODEL`); 15 is `PROFILE_TIMEOUT_MS`. "Try again" starts a new
match, which uses another of the three: the `{n} left today` that ends the reason line is how the
visitor sees what is left before pressing it.

**State 25, by `answer.failure.refusal`.** The first call was paid for and the second was never made.

| `refusal` | In the sentence | Reason line | After it |
|---|---|---|---|
| `budget_exhausted`, `day` | `today’s budget for model calls ran out before the second model could be asked` | `$2 a day spent · the second model was not called · matching is back at 00:00 UTC, in 9 h 12 min` | `Matching is paused until tomorrow, so a new match cannot start now. Search still works, with filters set by hand.` |
| `budget_exhausted`, `month` | `this month’s budget for model calls ran out before the second model could be asked` | `$40 a month spent · the second model was not called · matching is back on 2027-01-01 at 00:00 UTC` | `Matching is paused until {1 January}, so a new match cannot start now. Search still works, with filters set by hand.` |
| `unavailable`, `call_exceeds_budget` | `the second model could not be asked, because this site’s budget could not be checked` | `budget check failed · the second model was not called` | **Match again**, as states 11 to 13 |

Only the first row is drawn (`#match-failed-budget`).

**The sentence of states 11 to 13, 25 and 26 with one job:** `The search found the one job closest to
your CV, but {what}. It is listed below with the passage that matched best. …`

**Search by meaning unavailable: run on words, and say so** (state 14), rather than refuse. Why: the
three phrases are written by a model as search phrases, which is where word matching is at its best;
the second model still reads each ad and cites it, so a weak candidate is rejected in the open, not
recommended; refusing would throw away the wait and the first model call, and with the limit taken at
the start it would also cost the visitor one of three for nothing; and it is the rule the search page
already follows ("a search never fails because of a limit"). The cost: a job that says it in other
words may be missing, which the notice says. Decided (section 9, decision 2).

### 6.2 The search page with parsed filters

**The "Not filtered" line**

| `notFilterable` | Words |
|---|---|
| 1 | `Not filtered: “visa sponsorship”. This site has no filter for it, so check each ad.` |
| 2 or 3 | `Not filtered: “visa sponsorship”, “a four-day week”. This site has no filter for them, so check each ad.` |
| More than 3 | The first three, then `and {n − 3} more`; all of them are in the panel |
| An entry over 60 characters | Cut at 60 with `…` here and in the panel's row; whole in the panel's JSON |
| Empty | No line |

**Notices.** Heading by kind: a limit or a budget is **paused** (it comes back at a known time),
anything else is **unavailable**. Sentence, the same for all: `Your sentence was not read into filters,
so these results use all your words, with no filter on. Set filters with the chips.` The search runs
on the whole sentence, unfiltered, with only "+ Filter" in the chips row.

| `P.failure.reason` | Heading | Reason line | Try again |
|---|---|---|---|
| `timeout` | **Automatic filters are unavailable.** | `The model took longer than 2.5 seconds to read the sentence.` | yes |
| `model_refused` | unavailable | `The model declined to read this sentence.` | no |
| `invalid_output` (any detail) | unavailable | `The model’s answer could not be used.` | yes |
| `api_error` | unavailable | `The model’s API answered with an error.` | yes |
| `not_allowed`, `rate_limited`, `ip` | **Automatic filters are paused.** | `This address has had 30 sentences read this hour. Automatic filters are back at {HH:MM} UTC.` | no |
| `not_allowed`, `rate_limited`, `global` | paused | `The site has read today’s 1,500 sentences. Automatic filters are back at 00:00 UTC.` | no |
| `not_allowed`, `budget_exhausted`, `day` | paused | `Today’s budget for model calls ($2) is spent. Automatic filters are back at 00:00 UTC.` | no |
| `not_allowed`, `budget_exhausted`, `month` | paused | `This month’s budget for model calls ($40) is spent. Automatic filters are back on {1 January}.` | no |
| `not_allowed`, `unavailable` or `call_exceeds_budget` | unavailable | `The counter behind the limits could not be reached, so no model was called.` | yes |
| `invalid_query` | PR 7's invalid-input state; no notice of this kind | | |

"Try again" reads the sentence again (same address, no `f`). A sentence already in the cache is never
refused by a limit (PR 9a reads the cache first), so a paused visitor still gets filters on a sentence
someone has searched before.

**Both at once** (`#parse-both`): section 3.5. Sentence: `Your sentence was not read into filters, and
the jobs were found by word matching only. Set filters with the chips; jobs that say it in other words
are missing.` Parts: `Automatic filters: paused.` + its reason line; `Search by meaning: paused.` +
PR 7's reason line.

**Other fixed words**: section 3.4 (legend, dropped), 3.6 (panel), 3.7 (loading).

---

## 7. The slot table: what each slot shows when its field is missing or odd

Every slot says what it shows for each kind of value the code can return. The fields are the real
type's (5.1). The mock's `#match-worst`, `#match-cut` and `#parsed-stress` views draw the rows marked ◆.

The size of the worst case, measured: 8 jobs with 4 reasons and 2 gaps each, in Portuguese, every
source closed, is a page of 12,322 px at 360 px (about 1,500 px a job) and 7,468 px at 1280 px. The
ordinary result of the mock (4 cards, 4 rows under them) is 6,274 px and 3,591 px. Nothing is collapsed
to hide that length: the list at the top is where a visitor sees the whole answer, and `j` / `k` jump
between jobs.

### The match result

| Slot | Source field | Missing, empty or odd |
|---|---|---|
| Heading | `jobs.length`, each `assessment` | 0 jobs never reaches this screen (`no_jobs`, state 10). 1 job: its own two headings. Fit = 0: "None of the {n} jobs fits". Cut off with jobs not reached ◆: the cut-off form of 3.10. Every `assessment` is `null` (not drawn): `No answer for any of the {n} jobs`, no cards, the second list of 3.13 |
| The list at the top | `jobs` | 1 job: no list. At most 8 rows (`MATCH_JOBS`). A long title ◆: two lines, then an ellipsis; whole on the job and in the link's name. A section that did not parse ◆: the tag reads "No verdict". No company name: the title alone, no dot |
| Verdict tag | `assessment.verdict` | `parsed: false` ◆: dashed tag "No verdict given", the job is a card, after the cards with a verdict. A verdict line with a word outside the four is the same case: the parser returns `parsed: false`. `no_fit`: no card, the first list of 3.13. `assessment: null`: no card, the second list |
| Title | `job.title` | Very long ◆: wraps (`overflow-wrap: anywhere`), never cut on the card; 140 characters is 6 lines at 360 px. Another language ◆: shown as written, no `lang` |
| Company · location · workplace | `job.company.name`, `job.location`, `job.workplace` | PR 7's rules unchanged (`job-facts.ts`): no workplace ◆ gives the dashed tag "Workplace not stated"; a long location ◆ wraps |
| Pay · age | `job.salary`, `job.publishedAt` | No pay ◆: "Pay not published". No date ◆: the age and its dot are left out. A very long published string ◆ wraps |
| Note, line 1 | `excerpts.length`, `job.chunksTotal` | `chunksTotal` missing or under 2 ◆: `job facts + 3 of the ad’s passages`. `excerpts` empty ◆ (state 33): `read by the model: job facts only` |
| Note, line 2 | `assessment.gaps.length` > 0 | No gap: line left out |
| "Open all n citations" | count of source rows in the job | 0: no button. 1: `Open all 1 citation` |
| "Why it fits" | `assessment.reasons` | 0: heading left out. 1, or more than 4: show what came. 4 on a phone ◆: about 150 px each, closed |
| A line's text | `MatchLine.spans[].text` | A line with no text: skipped. Very long, or one unbroken token ◆: wraps anywhere. Markup or a URL ◆: shown as text, never linked. Another language ◆: as written |
| CV row (the upgrade only) | not in the type (5.1) | Absent: one paragraph. When it exists it is the model's paraphrase of the CV, never checked against it: never in quotation marks |
| Citation number | `spans[].citations[].blocks[]` | Two passages for one span ◆: two numbers side by side. The same passage twice in a line: one row. A block whose `chunkId` is in no job's `excerpts`: the row opens `block.text`, which every block carries |
| `uncited` tag | `MatchLine.uncited` | Shown on any line, in cards and in the first list of 3.13 |
| Source row, the ad | `block.section` | "" ◆: `the top of the ad`. Over 60 characters ◆: cut at 60 with `…` in the row, whole in the caption. Markup ◆: text. No position: the section alone |
| Source row, facts | `block.kind === "facts"` ◆ | `job facts, written by this site`, never a section name |
| Source row, another job | `sameJobAsSection === false` ◆ (state 29) | `another job’s ad: {title}`, the title cut at 40 with `…`; the caption has the whole title and the company. That job not in `jobs`: `another job’s ad`, and the caption `From a different job’s ad. Not this job’s ad.` |
| Opened passage | `excerpts[].text` found by `block.chunkId`, else `block.text` | 1,500 characters ◆: all of it, the page grows. Empty: the row is not a button and reads `{where} · passage text not returned`. The facts ◆: sans, the "written by this site" caption, never a `blockquote` |
| The marked part | `block.text`, inside its passage | A block as long as its passage, or every block of the passage cited: nothing marked, first form. `block.text` not found in the passage: `block.text` alone, first form. Never a mark in the facts passage (measured: 0) |
| In-job notice | every line `uncited` ◆ | "Nothing in this section is tied to the ad." (state 18) |
| In-job line | every citation `includesFacts` with no ad block ◆ | "Every citation here points at this job’s facts …" (state 19) |
| No lines | `reasons`, `gaps` and `notes` all empty ◆ | "The model gave a verdict and no reasons for this job." (state 20) |
| Gap heading | `assessment.gaps` | 0: left out. More than 2: show what came |
| "The model also wrote" | `assessment.notes` | 0: left out |
| A section shown whole | `assessment.raw` ◆ (state 28) | Long: all of it; the answer is 8,000 tokens at most in all. Empty string: treated as no section (state 21), the job goes to the second list |
| "View ad" / "Apply" | `job.jobUrl`, `job.applyUrl` | Not an `https:` URL: that link is not rendered (PR 7). Both missing: the row is left out |
| "Not a fit" row | `verdict: "no_fit"`; `notes`, then `reasons` and `gaps` if the model wrote any | No line: the title row alone (`the model wrote nothing about this job` would be untrue: it gave a verdict). Several lines: all, as answer lines, without headings |
| "No answer" row | `assessment: null` | One machine line, by the rule of 3.13: skipped, or not reached ◆ |
| Margin note | `searchMode`, the counts of the page | Line 2 starts at `hybrid ·` without the corpus count (5.1). `words only` when `searchMode.used` is `words_only` |
| "n left today" | the route (5.1) | Missing: every sentence that carries the number drops it (`Matching again uses another of today’s 3.`), and the notice's first reason line is left out |
| What was removed | `removed` | All 0 ◆: the zero forms of 6.1, in full. Large counts ◆: `3 e-mail addresses · 12 links` wraps |
| The spend line | `spend` | `costIsWorstCase` on any call ◆: `at most …` and the "booked at the worst case" part. One call (the failed list): `1 model call · $0.0031, paid by this site` |
| The dropped line | `answer.droppedCitations`, `answer.droppedSections` ◆ | Both 0: no line. One of them 0: that part left out |
| Closing sentence | `answer.answeredBy`, `answer.declined[]`; the time from the route (5.1) | No time: the sentence ends at the model, or at "declined to answer." Two declined: `after {a} and {b} declined to answer`. A declined `model` of `"unknown"` (the parser's word when the API names none): `after another model declined to answer` |
| Language | not returned (5.1) | No `lang` on model text. The site's own words (headings, labels, captions) stay English whatever the answer's language (section 9, decision 8) |

### The search page with parsed filters

| Slot | Source field | Missing, empty or odd |
|---|---|---|
| Model-set chips | `P.filters` | All empty (the sentence named no filter): no chips, no legend; the search runs on `q` and the margin note says `sentence read by … in 412 ms` |
| Legend | any chip with the square | None: no line |
| "Not filtered" | `P.notFilterable` | See 6.2. 20 entries of 200 characters ◆: three, each cut at 60, "and 17 more" |
| Dropped line | `P.dropped.length` | 0: no line. The entries themselves ◆ are shown only in the panel, as text |
| Panel, model line | `P.model`, `P.call`, tokens (P1) | Cache: "answer from the cache: no model call, no cost". No tokens: model and cost only. `call` null but `source` "model" (should not happen): model alone |
| Panel, "searched as" | `P.semanticQuery` | Empty: row left out |
| Panel JSON | `P` | Always valid JSON of validated values; long strings wrap (`pre-wrap`, `overflow-wrap: anywhere`) ◆ |
| `parse` row | page timer | Not measured: row left out and the total is the search's |
| Notice reason | `P.failure` | A `reason` the page does not know: unavailable, with `The sentence could not be read.` |

---

## 8. Keyboard and screen readers

Measured in Chromium (`measurements.txt`); a screen reader was not run (as PR 7, carried to PR 13).

**Contrast.** No new colour pair: 18 pairs found in the rendered pages, the lowest 6.11:1 in light and
7.08:1 in dark (Design 07's own lowest). Non-text: lowest 3.50:1 light, 4.16:1 dark. The refused
button's muted text on `--c-surface` is 6.32:1 / 7.22:1. A marked part of a passage is ink on
`--c-tint`, the panel's pair. That is a second use of `--c-tint`, which Design 07 kept for the panel
alone; the token's comment in `tokens.css` should say so when the mark is built.

**Not by colour alone.** Model-set chips: a square, and the name says it. Verdicts: fill, solid border,
dashed border, and the word. The running step: its word "running", `aria-current="step"`, and the bar.
Uncited: a dashed tag with the word. A cited passage's author: `blockquote` or not, serif or sans, and
the caption says who wrote it. A cited part: the tint, the underline, and the caption "The model cited
the marked part." A plainer row of the list at the top: no box, and its own words ("Not a fit", "Not
mentioned", "Not reached").

**Targets.** Every control is at least 44 px on a phone (measured at 320 and 360 px, all 46 views).
Source rows, "Open all" and the rows of the list at the top are 28 px in the margin with a fine pointer
and 44 px with a coarse one. The link inside the wait's sentence is an inline link (WCAG 2.5.8's
exception). Citation numbers are not controls.

**Reflow.** No horizontal scrolling at 320 px or at 640 px (1280 px at 200%), in any view, with every
citation open (measured).

**Focus order.** Skip link, wordmark, "Match my CV", then the page. Form: notice (when it took the
focus), CV box, chips, "+ Filter", "Clear", the button. Result: "Copy the result as text", the rows of
the list at the top (up to 8 links, in DOM order at every width), then each job: the card itself, "Open
all", each source row in reading order, "View ad", "Apply"; then the rows of the two lists under the
cards ("View ad", and a source row where a line is cited); then the two closing buttons. The list adds
up to 8 tab stops before the first job; a row moves the focus to its job, so the list is also the way
past the jobs before it.

**Where the focus goes.**

| Event | Focus |
|---|---|
| Submit with an empty or too-long CV | Stays in the CV box; the error is `role="alert"` |
| A match starts | The `h1` "Matching your CV" |
| The result or the failed list arrives | Its `h1`, which states the outcome |
| Cancel, or any refusal that returns to the form | The notice (`tabindex="-1"`) |
| Pressing the refused button | The notice that says why |
| Opening or closing a source | Stays on the row |
| A row of the list at the top | The job it names: the card (`tabindex="0"`) or the row under the cards (`tabindex="-1"`). A plain fragment link does this in the product; measured in the mock: Enter on the first row moves the focus to `job-ql-ledger`, on the first "Not a fit" row to `job-qn-backend` |
| "Change the CV or the filters" | The `h1` of the form |

**Keys.** `j` / `k` and the arrow keys move between jobs only while a job has the focus (WCAG 2.1.4,
as PR 7), which a row of the list gives it; `e` or Enter on a job opens or closes all its citations.
Enter or Space on a source row opens it. `/` focuses the search box on search pages only: `/match` has no search box and `/` types a
slash in the CV. Escape closes the filter editor, as built.

**Announcements.** One visually hidden `role="status"` element exists in the page from the first
render, empty, and only its text changes (PR 7's carried note: some readers skip a status inserted
together with its text):

- the wait: `Step 2 of 3: Searching 199 jobs.` on each step change, and `Taking longer than usual.`
  once. Never the seconds.
- the character count: at 13,500 `1,500 characters left`, then every 500, then at 15,000 `At the
  limit`. Not on every keystroke.
- the search page: `Reading your sentence`, then PR 7's count line (`aria-live="polite"`, as built).
- copy: `Copied.`

The notices on the result ("The answer was cut off.", "Search by meaning was unavailable for this
match.") are `role="status"` but arrive with the page, so they are not announced on their own: the
focus is on the `h1`, which is why a cut-off answer is in the heading's words too (3.10).

**Structure.** One `h1` per screen. Jobs are `h2`; "Why it fits" and the other headings of a job are
`h3` inside it. The list at the top is a `nav` with a name and an `ol`. The steps are an `ol`; a pair
is a `dl`; a passage of the ad is a `blockquote` with a `cite`, the facts passage is a `div`; a cited
part is a `mark`. The privacy block is a `div` with an `h2`.

**Not verified:** Firefox and Safari; a screen reader, and so whether a `mark` is announced (the
caption does not depend on it) and how the list's rows read; a larger default font size; `beforeunload`
on iOS Safari, which often does not fire (the "not saved" notice is the safeguard there); the wait with
a real 20-second match; any of it with real model output, including what a cut-off answer and a section
that did not parse look like when a model writes them.

---

## 9. Decisions, and open questions

### Decided by the CTO in review round 1 (PR #39)

The numbers are those of the first version's open questions.

1. **The size of a citation.** The API cites whole blocks, and PR 10a sends one block per passage, so a
   citation is a whole passage (up to 1,500 characters), shown closed. PR 10b tries one block per
   sentence. Both are designed: the closed row is the same, and the opened passage is whole or has the
   cited part marked (3.12).
2. **Search by meaning unavailable during a match: run on words only, and say so** (state 14). Agreed.
3. **The address rule** (section 4): no `f` means "read the sentence"; a new sentence replaces every
   chip, hand-set ones included. Agreed.
4. **Ads open in a new tab from the match result, and the page asks before it is left.** Agreed.
5. **Step events.** The route PR adds an `onStep` hook and a streamed response. Without them, the plain
   list of 3.9; no timers that pretend.
6. **The limit stays at the start, and nothing runs before it.** The day's match is taken before any
   work, and no check runs ahead of it: a count before the limiter would be a database query anyone
   can repeat for free, on a request that carries 15,000 characters. So a cancelled match, a CV the
   first model could not read, "search unavailable", "no job inside the filters" and a failed answer
   all count, and each says so in its own sentence (6.1, states 8, 9, 10, 24, 11 to 13, 25, 26). The
   first version's proposal (check "0 jobs pass" before the limit) is withdrawn. The route PR moves the
   budget check before the limit, so states 5 and 6 do not count.
7. **No minimum CV length in PR 10.** Decide after PR 10b's five real runs.
8. **English site words around an answer in another language.** Agreed for launch.
9. **"About $0.10" and the budget figures are shown to visitors**, from constants. $0.10 becomes
   PR 10b's measured figure.
10. **Embedded fonts.** Accepted for the mock. The CTO added "licence texts for the fonts embedded in
    design mocks" and "verify or remove the links in the research notes" to the list of things to do
    before the repository goes public.
11. **Model ids are shown as the API names them**, in mono. Agreed.

Also decided: **P5** (the search cannot take `semanticQuery` and `keywords`) is the CTO's to settle with
the AI engineer before PR 9's UI is briefed; the "searched as" row stays in the design (5.2). What the
match type does not have yet, and which PR brings it, is the last table of 5.1.

**The slot for a section that did not parse** (the review asked me to confirm it): the tag **No verdict
given** and one uncited paragraph, as the review read it, with two differences. The heading is **The
model wrote**, not "The model also wrote": nothing comes before it. And it has its own notice, "This
section could not be split into reasons and gaps." The notice of state 18 ("The model cited no passage
for this job") would be untrue here, because the parser dropped the citations the model did write.

### Open after this round, each with a recommendation

A. **Where a cited sentence sits in its passage.** If PR 10b sends one block per sentence, the page
   needs to know which part of the passage to mark. *Recommendation:* a cited block carries a start and
   an end inside its passage. Without them the page searches for `block.text` in the passage and falls
   back to the whole passage when it is not found (3.12), which works and is one more thing to break.
B. **The words for `call_exceeds_budget`.** `cvMatchMessage` says "This CV is too long to match. Try a
   shorter one."; `refusal.ts` calls the case "a bug in the caller", and a CV is capped at 15,000
   characters before this check. *Recommendation:* the words of state 7 ("a fault in this site, not in
   your CV"), and no advice to shorten.
C. **The list of the jobs sits in the margin on a desktop.** It makes the head 121 px taller (the first
   title moves from 399 px to 520 px), because the margin is then longer than the column beside it.
   The alternative, in the column under the notices, pushes the first title down by the list's whole
   height (8 rows of 28 px or more; not measured). *Recommendation:* the margin: a list of pointers is
   what the margin holds, and 121 px is less than 8 rows.
D. **The cost of a match is shown** (`2 model calls · $0.0943, paid by this site`). It was not in the
   first version; `spend` exists and this site teaches how it works. *Recommendation:* show it. It is
   also the second thing to cut (section 10).
E. **State 7 with `cause: "database"` cannot say whether it counted** (the limiter refusing and the
   ledger failing at the first call give the same outcome; the second happens after the day's match is
   taken). *Recommendation:* the route's `counted` (5.1) covers it; until then the page says nothing
   about counting in that state.
F. **A final refusal does not say which models declined.** The parser knows (`declined`), but
   `AnswerFailure` carries only `category`, so the reason line of state 11 names the last model alone.
   *Recommendation:* leave it; PR 15b's panel can carry the list if it wants it.
G. **The words in `MESSAGES` and `cvMatchMessage`** are shorter than 6.1's, and the page shows 6.1's.
   *Recommendation:* replace them with 6.1's when the route PR is written, so each string has one
   source.

---

## 10. What to cut first

Not in PR 10's first build at all, because the type does not carry what they need (5.1): the "CV" /
"Job" pair, the marked part of a passage, the answer's time, the step states of the wait, "n left
today". Each has its "without it" form, and that form is what gets built.

Then, in this order, if PR 9 or PR 10 runs long. Nothing in the list breaks a rule of the spec.

1. "Copy the result as text" (both buttons, and the sentence that points at it).
2. The spend line of the closing block.
3. The dropped line of the closing block (state 32): PR 15b's panel has the detail.
4. The form's margin note, and the result's margin note.
5. "Open all n citations" (and with it `e` on a job).
6. `j` / `k` on the match result.
7. The panel's second JSON block after an edit by hand.

Do not cut: the "not saved" notice and the `beforeunload` guard; the `uncited` tag and the two in-job
lines (states 18 and 19); the facts passage's sans face and caption; the privacy block; the reason
line of every notice; the refused button staying focusable; what was removed, in both forms and with
its zero case; the cut-off notice, its heading and the "not reached" rows (a job the model never got to
must not read as a job it rejected or skipped); the notice of a section that did not parse; the
sentence that says an attempt counted (states 8, 9, 10, 24); the caption of a citation of another job's
ad; the list of the jobs at the top.

---

## 11. Amendment 91: a PDF, read in the browser

PRD 002, section "PDF upload, read in the browser (amendment, #91)"; issue #91. The mock is
`design/10-match/upload/index.html` (open it, pick a view in the bar at the bottom, or put `#idle`,
`#reading`, `#filled`, `#no-text`, … in the address). Unlike the mock above, its sections 1 and 2 are
`src/app/tokens.css` and `src/app/globals.css` **as on main today**, so it shows the built form; its
section 3 is everything this amendment adds. Measured numbers: `upload/measurements.txt`. Research:
`design/91-research.md`. Where this section and the mock disagree, this section wins.

**What does not change:** the route, the limits, the budget, the textarea's rules (3.8: no `name`, no
`maxlength`, the count from 13,500, the error words, `aria-invalid`), the focus rules of section 8, the
CV living in page memory only. The server still receives text only. No new token, no new colour.

### 11.1 Where it goes on the form

```
label.cv-label "Your CV, as text"
p#cv-hint.cv-hint
textarea#cv.cv              ← or, while reading, div#cv-reading.cv-reading in its place (11.3)
p#cv-source.cv-source       ← new: only when the box's text came from a PDF and was not edited since
p#cv-count.cv-count         (unchanged)
p#cv-error.field-error      (unchanged: empty, over 15,000)
div.cv-file                 ← new: "or", the picker's button, the hidden input, its hint
p#cv-file-error.field-error ← new: the file's own errors (11.5)
div#cv-replace.notice.cv-replace ← new: only while asking to replace edited text (11.4)
div.cv-filters …            (unchanged from here down, but one new privacy paragraph, 11.6)
```

The file's errors are **not** the box's: they never set `aria-invalid` on the textarea, and the box's
text is unchanged by every one of them. A PDF over 15,000 characters is the one case that sets the
box's error, because the box then holds too much text (11.5).

### 11.2 Components

| Part | Spec |
|---|---|
| `div.cv-file` | flex, wrap, `align-items: center`, gap 8 px × 12 px, 12 px under whatever is above it, max 640 px |
| `span.or` | `or`, sans 13, `--c-muted`, `aria-hidden="true"` (the button's name stands alone) |
| `button#cv-file-btn.btn.btn-line` | `type="button"`. Text **Choose a PDF**; **Choose another PDF** once the box holds text from a PDF or a PDF is being read. 44 px tall (`--tap`), sans 13 600, padding 0 12 px, a 16 px file outline icon before the text (`aria-hidden`, `currentColor`, 1.5 px stroke; the mock's SVG). `aria-describedby="cv-file-hint"`, plus `cv-file-error` while that shows. Click calls `input.click()`. **Never** `disabled` or `aria-disabled`: choosing a file while one is being read cancels the first read |
| `input#cv-file[type=file]` | `accept="application/pdf,.pdf"`, `hidden`, `tabindex="-1"`, no `name`, no `multiple`, not inside the form's submission (it has no `name`). Its `value` is reset to `""` after each pick, so picking the same file again fires `change` |
| `p#cv-file-hint.cv-file-hint` | `PDF, up to 10 MB. Read on this device, never sent.` sans 13, `--c-muted`, `flex: 1 1 220px` (beside the button from about 420 px, under it on a phone) |
| `div#cv-reading.cv-reading` | Same box as `.cv`: 100% wide, max 640, height `16 × 1.5 × --cv-lines + 32` = 272 px (measured equal, so nothing under it moves), 1 px **dashed** `--c-control` border, radius 8, `--c-surface` fill, padding 16, content centred vertically, gap 8. Holds: `p.name` (sans 16/1.5, 500, `--c-ink`, `overflow-wrap: anywhere`), `div.bar` (`aria-hidden`; 4 px, max 320 px, `--c-line` track, `--c-machine` fill set by `--done`, 140 ms width transition, none under reduced motion), `p.machine` (page progress, 11.6). While it shows, the textarea stays in the DOM with `hidden`, so `label[for=cv]` still points at it |
| `p#cv-source.cv-source` | 8 px under the box; 12 px left padding and a 1 px `--c-machine` rule at its left (the margin note's rule: the text was taken out by code); sans 13/1.5, `--c-ink` (not muted: it asks for something); the file name in 600; `overflow-wrap: anywhere`. Added to the textarea's `aria-describedby` while shown |
| `p#cv-file-error.field-error` | PR 7's `.field-error`, unchanged, 4 px under `.cv-file`, `role="alert"`, the text inside a `<span>` (so a long file name wraps instead of pushing the `!` out: `min-width: 0` on the span, `overflow-wrap: anywhere`) |
| `div#cv-replace.notice.cv-replace` | The form's `.notice`, unchanged (3 px left rule), `role="group"`, `aria-labelledby="cv-replace-h"`, `tabindex="-1"`. `strong#cv-replace-h` then the sentence, then `.ways` (12 px above): `button.btn.btn-solid` **Replace the text** and `button.btn.btn-line` **Keep my text** |
| Match button while reading | `aria-disabled="true"` with 3.8's refused style. Pressing it starts nothing and says `Still reading {file}.` in the status region; the focus stays |

The file name is untrusted text: a React text node, never HTML, never a link, never cut (it wraps).
The mock's `long-name` views measure an 81-character name at 320 px: no overflow.

### 11.3 The flow, and what each step does

1. **Choosing** (system picker open): the page does not change. Cancelling the picker changes nothing.
2. **Checked before reading**, in this order, from the `File` object only: type (`type ===
   "application/pdf"` or a name ending `.pdf`, case-insensitive; then the first 5 bytes are `%PDF-`,
   so a renamed `.docx` is caught as "not a PDF", not as "could not be read"), then size (over
   10 × 1024 × 1024 bytes). A refusal here shows its error (11.5); PDF.js is not loaded.
3. **Asking**, only if the box has text the visitor wrote or changed (11.4). Otherwise straight on.
4. **Reading:** the panel replaces the box; PDF.js is imported (the first time only, the machine line
   says `loading the PDF reader` and the bar sits at 12 %); then each page sets `page {p} of {t}` and
   `--done`. The status region says `Reading {file}.` once, never the pages.
5. **Filled:** the box comes back with the text, scrolled to its top; `#cv-source` shows; the button
   reads **Choose another PDF**; the status region says `Text from {file} is in the box: {n}
   characters. Check it before you match.` The focus stays on the picker's button (where the picker
   returns it). It does **not** move to the box: on a phone that opens the keyboard over the text the
   visitor should read. The count and the box's error then behave as if the text had been pasted.
6. Any failure at 4 (11.5) puts the box back exactly as it was before step 1.

**Text from PDF.js:** items joined with a space within a line and a newline between lines (PDF.js's
`hasEOL`), one blank line between pages, then `trim()`. No other cleaning: what the box shows is what
the server gets. **"Edited"** means the box's text differs from the text last filled from a PDF, or
the box had any text and none came from a PDF. Once the visitor edits filled text, `#cv-source` goes
(it would no longer be true that the box is "text from {file}").

### 11.4 Replacing text the visitor wrote

Shown after the file is picked and passes step 2, before reading, under the file row; the box keeps
the visitor's text in view while they decide. The focus moves to `#cv-replace` (its name is the
heading). Tab: **Replace the text**, then **Keep my text**.

- **Replace the text:** the notice goes, reading starts (11.3, step 4), the focus goes to
  `#cv-file-btn`.
- **Keep my text**, or Escape while the focus is inside the notice: the notice goes, nothing else
  changes, the focus goes to `#cv-file-btn`, the status region says `Kept your text.`
- Typing in the box, or picking another file, while it shows: the notice goes as if **Keep my text**.

Never `window.confirm`, never a modal.

### 11.5 Every state, and its exact words

`{file}` is `File.name` as given. `{mb}` is the size in MB (1024 × 1024 bytes), one decimal.

| # | State | Box | Where the words go | Words |
|---|---|---|---|---|
| U1 | Idle | empty or as typed | `#cv-file-hint` | `PDF, up to 10 MB. Read on this device, never sent.` |
| U2 | Choosing | unchanged | — | (the system picker) |
| U3 | Reading | the panel | `.cv-reading .name` / `.machine` | `Reading {file}…` / `loading the PDF reader` (first pick only), then `page {p} of {t}` |
| U4 | Text filled | the text | `#cv-source` | `Text from **{file}**. Check it: two-column CVs can come out in the wrong order. Your file stays on this device.` |
| U5 | No text found (a scan: the trimmed text is empty) | unchanged | `#cv-file-error` | `No text found in this PDF. Paste the text instead.` |
| U6 | Not a PDF | unchanged | `#cv-file-error` | `{file} is not a PDF. Save it as a PDF, or paste the text.` |
| U7 | Too large (over 10 MB) | unchanged | `#cv-file-error` | `{file} is {mb} MB, over the limit of 10 MB. Paste the text instead.` |
| U8 | Could not be read (password, broken, PDF.js threw) | unchanged | `#cv-file-error` | `This PDF could not be read. Paste the text instead.` |
| U9 | The PDF reader did not load (the import failed: offline, blocked) | unchanged | `#cv-file-error` | `The PDF reader did not load. Check your connection and choose the file again, or paste the text.` |
| U10 | Over 15,000 characters | **filled, whole, never cut** | `#cv-source` and `#cv-error` (state 2 of 6.1, shown at once) | U4's words, and `{n} characters: {n − 15,000} over the limit of 15,000. Shorten it and match again.` |
| U11 | Replacing edited text | unchanged, in view | `#cv-replace` | **Replace the text in the box?** `It has text you wrote or changed. The text from {file} would take its place, and yours would be lost.` Buttons: `Replace the text` · `Keep my text` |

U9 is not in the PRD: PDF.js is fetched on the first pick, so that fetch can fail. A file error stays
until the next pick or the next change to the box. Numbers in every sentence come from constants
(`MAX_CV_CHARS`, and a new `MAX_PDF_BYTES = 10 * 1024 * 1024` beside it), as `words.ts` does today.

### 11.6 Words that change elsewhere

| Where | Today | From this amendment |
|---|---|---|
| `p.lead` | `Paste your CV. A model reads it…` | `Paste your CV, or choose its PDF. A model reads it against the open jobs closest to it and says which fit, with each reason tied to a passage of the ad.` |
| `#cv-hint` | `Up to 15,000 characters, about five pages. No file upload. Write in any language: …` | `Up to 15,000 characters, about five pages. Write in any language: the answer comes in the CV’s language.` ("No file upload." goes) |
| Privacy, new **first** paragraph | — | **A PDF stays on this device.** `This browser takes the text out of it and puts it in the box above. The file is never sent: only the text in the box is, when you press Match my CV.` |
| Margin note, new 4th line | — | `a PDF is read in this browser, never sent` |
| `/about`, section 3, a new paragraph in `.prose` before "What is removed first." | — | **A PDF is read on your device.** `If you choose a PDF on the match page, your browser takes the text out of it and puts it in the box, where you can check it. The file itself is never sent, to this site or anyone else: only the text is, when you press Match my CV, as if you had pasted it.` |

### 11.7 Keyboard and screen readers

- **Tab order** (measured): box → **Choose a PDF** → Filter → … → Match my CV. The hidden input is
  never a tab stop.
- **Name:** the button's name is its visible text (`Choose a PDF` / `Choose another PDF`; WCAG 2.5.3);
  its description is the hint, and the error while one shows. Measured: `Choose a PDF | described
  by: PDF, up to 10 MB. Read on this device, never sent.`
- **Announcements** go through the page's one existing `role="status"` element (section 8), whose
  text only changes: `Reading {file}.` · `Text from {file} is in the box: {n} characters. Check it
  before you match.` · `Kept your text.` · `Still reading {file}.` The file errors and U10's box error
  are `role="alert"` (already in the DOM, empty, as `#cv-error` is), so they are read once, when set.
- **Focus:** stays on the picker's button through reading and filling; moves to `#cv-replace` when it
  appears and back to the button when it goes. Escape inside it is **Keep my text**.
- **Voice control:** "click Choose a PDF" works because it is a real button.

### 11.8 Measured, and not verified

Measured in Chromium (`upload/measurements.txt`), 15 views: lowest text contrast 6.32:1 light, 7.22:1
dark (the refused Match button while reading, already 3.8's pair); every new pair is an existing one.
No target under 44 px at 320 or 360 px. No horizontal overflow at 320, 360, 640 or 1280 px, the
81-character file name included. Reading panel 272 px = box 272 px, and the Match button does not
move between idle and reading. The picker's button sits at 580 to 624 px from the top at 360 px:
inside a 760 px-tall phone screen, under the fold of a 640 px one (the lead now names the PDF, so it
is announced above the fold either way). No request, no console error.

**Not verified:** a real PDF.js run (the mock fakes reading); how real two-column CVs come out (the
mock's jumbled text is written by hand to look like it); iOS and Android pickers (whether `accept`
greys out non-PDFs in Files / Drive); Firefox and Safari; a screen reader.

### 11.9 Committed screenshots (`upload/screenshots/`, 1x)

`idle-360-light`, `reading-360-dark`, `filled-360-light`, `filled-two-column-1280-light`,
`no-text-360-dark`, `not-pdf-1280-dark`, `over-limit-360-light`, `replace-1280-light`. Every view at
both widths and themes: `NODE_PATH="$(npm root -g)" node design/10-match/upload/screenshot.cjs --all`
(into the git-ignored `upload/screenshots/all/`).
