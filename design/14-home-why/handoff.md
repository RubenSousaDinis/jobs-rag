# Design 14 handoff: the home page's first screen, direction A

For the frontend engineer. The CEO chose direction A on 2026-12-18. The mock is
`design/14-home-why/direction-a.html`. Open it and use the bar at the bottom to switch between
`today`, `fallback`, `paused` and `nocorpus`, and between light and dark. You can also put the state in
the address, e.g. `#state=paused&theme=dark`. The measured numbers are in `measurements.txt`.

Where the mock and this file disagree, **this file wins**. Design 07's handoff
(`design/07-search/handoff.md`) and Design 10's still hold for everything this file doesn't cover:
its section 0, the untrusted-text rule, and same-tab links, except links to an ad, which open a new tab
(PR 7b; the home page's since PR 7h).

Contents: 1 what changes · 2 tokens · 3 layout by width · 4 markup · 5 the example reason: where it
comes from · 6 states · 7 classes reused · 8 new CSS · 9 copy · 10 keyboard and screen readers ·
11 tests · 12 don't guess.

---

## 1. What changes on `/` (src/app/page.tsx)

| Now | After |
|---|---|
| h1 "Search N open jobs in plain words, then see *why each result ranked where it did.*" | h1, CMO copy (section 9). No number in the h1. |
| `.corpus` line under the examples | Merged into the sub-line under the h1 (`p.hero-sub`): count, Ashby as the source, and the "updated" time. |
| `p.more` link "Or paste your CV…" | Replaced by the proof card (`section.proof`) directly under the search box. |
| `.split` with `.side > .specimen` (the RRF formula) | `.split` and `.specimen` go. The specimen's content moves into a **closed** `details.why-ranked` under "Try one". |
| "Try one" right under the box | Moves below the proof card (below the fold at 360 px, still above it at 1280 px). |

The header, footer, `SearchBox`, `HomeStatus`, `ExampleLink` and `HOME_EXAMPLES` are unchanged.
`HomeStatus` stays directly under the `SearchBox`, as it is now.

## 2. Tokens

No new token and no new colour. Everything below uses `src/app/tokens.css` as it is.

## 3. Layout by width

**Under 600 px (designed at 360 × 740):** one column, in this order: h1, `.hero-sub`, search box,
`.proof`, then `.below` ("Try one", `details.why-ranked`).
Measured at 360 × 740: the search box ends at 294 px, the edge line (`.proof h2`) at 393 px, the
source line of the example at 629 px, and **Match my CV** at 681 px. In the paused state, the paused
line ends at 700 px. **All of it must stay above 740 px.** If the CMO's copy adds lines, cut from the
h1 first, not from the card.

**600 to 1179 px:** the same single column, centred at 640 px (`.frame`'s existing rule).

**1180 px and up:** `.hero` becomes the two-column grid of the results page (`--col-main` 640,
`--gutter` 40, `--col-margin` 380). `.hero-lead` (h1, sub-line, box) and `.below` sit in column 1.
`.proof` sits in column 2, spanning both rows, aligned to the top of the h1.
**The passage is open by default here** (section 5.4). Measured at 1280 × 800: the card ends at
611 px, the search box at 383 px.

## 4. Markup (semantics are not optional)

```html
<div class="hero">
  <div class="hero-lead">
    <h1>{CMO h1}</h1>
    <p class="hero-sub">{CMO sub-line with <b>{count}</b> and the updated time}</p>
    <SearchBox />  <HomeStatus />
  </div>

  <section class="proof" aria-labelledby="edge">
    <h2 id="edge">{CMO edge line, with <em>checked against the ad.</em>}</h2>
    <figure class="ex" aria-label="An example reason from the example match">
      <figcaption class="ex-cap">{caption, section 6}</figcaption>
      <p class="ex-job"><span class="verdict verdict-strong">Strong fit</span>{job title}<span class="co">{company}</span></p>
      <dl class="pair">
        <dt>CV</dt><dd>{CV side}</dd>
        <dt>Job</dt><dd class="job">“{cited sentence}”<span class="cn" aria-hidden="true">1</span></dd>
      </dl>
      <button class="src-btn machine" type="button" aria-expanded="false" aria-controls="ex-q1">
        <span class="cn">1</span>{check icon, aria-hidden}<span>Checked · show it in the ad</span><span class="chev"></span>
      </button>
      <blockquote class="cited" id="ex-q1" hidden>
        <p>{passage, with <mark> around the cited sentence}</p>
        <cite>From the ad’s {section name}{ · <a href=jobUrl>View the ad</a> only when the jobs are real}</cite>
      </blockquote>
    </figure>
    <div class="proof-go">
      <a class="btn btn-line" href="/match">Match my CV <ArrowOn /></a>
      <p class="claims">{CMO claims line, with <a href="/about#data">your CV isn’t stored</a>}</p>
    </div>
  </section>

  <div class="below">
    <div class="examples">… as now …</div>
    <details class="why-ranked">
      <summary>Why each result ranked where it did <small>every result carries a note</small><span class="chev"></span></summary>
      <div class="inner">… one sentence, then the current specimen's title, .quote and <NoteLines> …</div>
    </details>
  </div>
</div>
```

- The verdict tag uses the job's real verdict and its existing class (`verdict-strong` etc.). The pick
  rule in section 5 only takes strong fits, so in practice it always reads "Strong fit".
- `{section name}`: the cited passage's section name, as `/match` shows it in `.cited cite`. When the
  passage has none, write "From the ad".
- The `.cn` inside the Job `dd` is `aria-hidden`. The button carries the number for screen readers.

## 5. The example reason: where it comes from

### 5.1 Source

The home page reads the same file `/match/example` reads: `loadExample(new Date())`
(`src/lib/match/example/load.ts`). That function returns today's example when it is valid and fresh,
and the committed fallback otherwise. **The home page never calls a model and never writes a reason.**
Cache it as `/match/example` does (revalidate hourly). Never on every request.

### 5.2 The pick rule: the first cited reason

Walk `outcome.jobs` in order. Take the first job whose assessment has `parsed: true` and
`verdict: "strong"`. In that job's `reasons`, take the first `MatchLine` that meets all of these:
- `pair !== null`
- at least one span of `pair.job` carries a citation with `includesFacts === false` and
  `sameJobAsSection === true`
- that citation's blocks resolve to a sentence of the ad's passage, the same way `/match` marks
  `.cited mark`

From it:
- **CV** = `pair.cv.text`.
- **Job** = the cited sentence, character for character, in curly quotes. Don't use `pair.job.text`:
  the model may paraphrase, and the card promises the ad's own words.
- **Passage** = the cited passage, with that sentence marked. Reuse `/match`'s code for this.

### 5.3 What to do when the pick finds nothing

- If today's example has no qualifying reason, use the fallback file with the same rule, and show
  the fallback caption (section 6).
- The committed fallback must yield a reason. A test enforces that (section 11). If it ever fails, the
  build fails, never the visitor.

### 5.4 Open by default from 1180 px

Server-render the passage closed (`hidden`, `aria-expanded="false"`). On the client, if
`matchMedia('(min-width: 1180px)')` matches, open it in a layout effect before paint. That opens it
only in the margin column, so the left column never moves. Below 1180 px it stays closed: one tap
opens it.

## 6. States

| State | Condition | What changes |
|---|---|---|
| `today` | `loadExample` returned `kind: "today"`, `jobsAreReal: true`, and the pick found a reason | Caption **"Example: an invented CV, today’s open ad."** `cite` ends with **View the ad**, which links to the job's `jobUrl` in a new tab (changed by PR 7h: the installed app may have no Back button; every other ad link already did, PR 7b). |
| `fallback` | Fallback file in use, or today's had no reason to pick | Caption **"Example on invented jobs: CV and ad are made up."** No **View the ad** (no ad exists). Same layout. |
| `paused` | `matchLinksShown(process.env)` is false. The header's "Match my CV" is already hidden by today's code. | `.proof-go` shows `p.paused-line` instead of the button and claims: **CV matching is paused until 00:00 UTC.** followed by `a.link` **See the whole example match** → `/match/example`. The example stays. If the pause isn't the daily cap (e.g. no API key), leave out "until 00:00 UTC". |
| `nocorpus` | `homeCorpus` returned null | `.hero-sub` drops the count and the time. Nothing else moves. |

Both themes: the Margin palette through `prefers-color-scheme`, with no special cases. The machine
blue `em` in the edge line is `--c-machine` in both themes.

Measured in every state × 360/1280 × light/dark: all required elements are above the fold. The
lowest text contrast is 6.83:1 in light and 7.87:1 in dark. No horizontal overflow, and no tap target
under 44 px.

## 7. Classes reused unchanged (globals.css)

`.frame`, `.top`, `.wordmark`, `.nav`, `.search` and its children, `.btn`, `.btn-solid`, `.btn-line`,
`.link`, `.arrow`, `.examples` (and its `a`, `small`, `h2`), `mark`, `.cn`, `.pair` and `.pair dt`,
`.verdict`, `.verdict-strong`, `.src-btn`, `.src-btn .cn`, `.chev`, `.cited`, `.cited p`,
`.cited cite`, `.cited mark`, `.machine`, `.quote`, `.note-lines` (through `<NoteLines>`), `.foot`.

**Remove** from the home page: `.split`/`.side` usage, `.specimen` (and its four rules, unless
something else uses them: grep first), `.hero .more`, and `.corpus` (when nothing else uses it).

## 8. New CSS (paste into globals.css, replacing the `/* ---- home ---- */` block's `.hero` rules)

`.sub`, `.go` and `.lead` already mean other things in globals.css (the /about subheads, the /match
form row, the page leads). That's why these names are `.hero-sub`, `.proof-go` and `.hero-lead`.
Don't shorten them.

```css
/* ---- home (design 14, direction A) ---- */
.hero { padding-top: var(--space-5); display: grid; grid-template-columns: minmax(0, 1fr); }
.hero h1 { font: 600 var(--text-display-narrow)/1.12 var(--font-sans); letter-spacing: var(--track-display); max-width: 17ch; }
.hero-sub { margin-top: var(--space-2); color: var(--c-muted); max-width: 52ch; }
.hero-sub b { color: var(--c-ink); font-weight: 600; }
.hero .search { margin-top: var(--space-4); }
.proof { margin-top: var(--space-4); padding: var(--space-4); border: var(--rule) solid var(--c-control); border-radius: var(--radius); max-width: var(--col-main); }
.proof h2 { font: 600 var(--text-quote)/1.3 var(--font-sans); letter-spacing: -0.01em; }
.proof h2 em { font-style: normal; color: var(--c-machine); }
.ex { margin: var(--space-3) 0 0; padding-top: var(--space-3); border-top: var(--rule) solid var(--c-line); }
.ex-cap { font-size: var(--text-note); color: var(--c-muted); line-height: 1.4; }
.ex-job { margin-top: var(--space-2); font-size: var(--text-sm); font-weight: 600; line-height: 1.6; }
.ex-job .verdict { margin-right: var(--space-2); vertical-align: 1px; }
.ex-job .co { display: block; font-weight: 400; color: var(--c-muted); line-height: 1.4; }
.ex .pair { margin-top: var(--space-2); font-size: var(--text-base); }
.ex .pair dd.job { font-family: var(--font-serif); font-size: var(--text-quote); line-height: 1.32; }
.ex .src-btn svg { flex: none; }
.ex .cited { margin-bottom: var(--space-2); }
.proof-go { margin-top: var(--space-2); display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-4); }
.proof-go .btn { flex: 1 1 auto; }
.claims { font-size: var(--text-sm); color: var(--c-muted); }
.claims a { text-underline-offset: 3px; }
.paused-line { font-size: var(--text-sm); }
.below { margin-top: var(--space-6); display: grid; gap: var(--space-5); max-width: var(--col-main); }
.below .examples { margin-top: 0; }
.examples h2 { margin-bottom: var(--space-1); }
.why-ranked { max-width: var(--col-main); border-top: var(--rule) solid var(--c-line); border-bottom: var(--rule) solid var(--c-line); }
.why-ranked summary { list-style: none; min-height: var(--tap); display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); cursor: pointer; font-weight: 600; }
.why-ranked summary::-webkit-details-marker { display: none; }
.why-ranked summary small { font: 400 var(--text-note)/1.3 var(--font-mono); color: var(--c-machine); }
.why-ranked[open] summary .chev { rotate: 225deg; translate: 0 2px; }
.why-ranked .inner { padding: 0 0 var(--space-4); }
.why-ranked .inner > p { font-size: var(--text-sm); color: var(--c-muted); max-width: 60ch; }
.why-ranked .title { font: 600 var(--text-quote)/1.3 var(--font-sans); letter-spacing: var(--track-tight); margin-top: var(--space-3); }
.why-ranked .note-lines { display: grid; margin-top: var(--space-3); }
@media (min-width: 1180px) {
  .hero { grid-template-columns: var(--col-main) var(--col-margin); column-gap: var(--gutter); padding-top: var(--space-7); }
  .hero-lead { grid-column: 1; }
  .hero h1 { font-size: var(--text-display); max-width: 15ch; }
  .hero-sub { font-size: var(--text-quote); margin-top: var(--space-3); }
  .hero .search { margin-top: var(--space-5); }
  .proof { grid-column: 2; grid-row: 1 / span 2; margin-top: 0; align-self: start; padding: var(--space-5); }
  .below { grid-column: 1; margin-top: var(--space-5); }
  .proof-go .btn { flex: 0 0 auto; }
  .ex .src-btn { min-height: var(--tap); }
}
```

`.ex .src-btn { min-height: var(--tap); }` in the 1180 px block is needed, not decoration:
globals.css sets `.src-btn { min-height: 28px; }` from 1180 px for `/match`'s margin, and on the
home page the button is the only way to open the sentence, so it keeps 44 px. Put this block after
that rule.

## 9. Copy

Every string below is **CMO copy from #122**. The mock's words are placeholders (marked `data-ph`).
Put them in one module, e.g. `src/lib/ui/home-words.ts`, so the CMO's change is one file:

| Slot | Mock placeholder | Owner |
|---|---|---|
| h1 | Search open jobs the way you’d describe them. | CMO copy from #122 |
| `.hero-sub` (with corpus) | **{count}** open jobs from companies hiring on Ashby. Updated {today, HH:MM UTC}. | CMO copy from #122 (the count and time come from `homeCorpus`) |
| `.hero-sub` (nocorpus) | Open jobs from companies hiring on Ashby, searched by meaning. | CMO copy from #122 |
| `.proof h2` | Or paste your CV. Every reason quotes the ad’s own sentence, *checked against the ad.* | CMO copy from #122 |
| `.claims` | Free · no sign-up · [your CV isn’t stored](/about#data) | CMO copy from #122 |
| `.paused-line` | **CV matching is paused until 00:00 UTC.** [See the whole example match](/match/example) | CMO copy from #122 |

Fixed strings owned by design, which the CMO may edit: the two captions (section 6), "Checked · show
it in the ad", "From the ad’s {section}", "View the ad", "Match my CV", "Why each result ranked where
it did", "every result carries a note".

Claims rule (PRD 001 amendment): the first screen may claim only what `/about` states. That means
free (section 1), no accounts (section 3) and the CV not kept (section 3). If the CMO's words claim
anything else, raise it with the CPO before building it.

"Ashby" names the source only. The footer's "Not affiliated with or endorsed by Ashby" stays as it is.

## 10. Keyboard and screen readers

Tab order at 360 px, as measured: wordmark → Match my CV (header) → search box → Search → example
source button → Match my CV → "your CV isn’t stored" → the examples → "Why each result ranked"
summary.
- The source button: `aria-expanded` and `aria-controls` point at the passage. Its accessible name
  is "1 Checked · show it in the ad". Enter and Space toggle it. Focus stays on the button.
- `figure` is labelled "An example reason from the example match", so a screen reader never hears
  the quote as the visitor's own result.
- `details`/`summary` is native. Don't rebuild it.
- Every focusable element shows the existing 2 px `--c-focus` ring.

## 11. Tests the PR should add

1. Pick rule on the committed fallback: it returns a reason, the Job text is a substring of the ad's
   passage, and `includesFacts` is false.
2. Pick rule on a synthetic "today" file with no strong fit, or no pair: it falls back to the fallback,
   with the fallback caption.
3. Caption and "View the ad" by kind: `today` + `jobsAreReal` shows the today caption and the link;
   the fallback shows the invented caption and no link.
4. Paused: with `matchLinksShown` false, there is no `/match` link and there is a `/match/example` link.
5. Nocorpus: no digit in `.hero-sub`.
6. Untrusted text: every string of the example (CV side, cited sentence, passage, title, company) is
   rendered as text. A `<b>` inside one makes no element (Design 10's rule).
7. The home page imports no model client (as `/match/example`'s test already checks for its own
   imports).

The fold can't be checked in Vitest. Check it in the PR with a screenshot at 360 × 740, and the
CPO's acceptance walk checks it again.

## 12. Don't guess

- **Never hand-write or edit the example reason**, and never show a fallback (invented) reason
  without the "invented" caption.
- The Job line is the **cited sentence**, not the model's Job text.
- No new colour for "checked": the check mark and the source line are `--c-machine`, as `/match`
  already does. No green.
- Don't move the search box below the card at any width. The card always follows the box.
- The CV match entry must stay above 740 px at 360 wide in every state. If the copy is longer than
  the placeholders, shorten the h1 or ask the CPO. Don't shrink type below the tokens.
- B and C (`direction-b.html`, `direction-c.html`) are the record of the round. Don't build anything
  from them.
