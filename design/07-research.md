# Design 07: search UI, research note

Written 2026-12-12 for the mocks in [`07-search/`](07-search/index.html). Short on purpose.

How to read the sources: **read** means I opened the page today; **summary** means I only saw a
search-result summary of it. I did not open live job
boards (most need scripts or a login), so nothing here is claimed about a named job board.

## What I looked at, and what I took

### Filters as chips

- Baymard, "How to design applied filters" (**read**):
  <https://baymard.com/blog/how-to-design-applied-filters>
  - Always show an overview of the applied filters; a count alone is not enough. 28% of their
    desktop benchmark sites show none.
  - Each filter is a large chip with an "x", plus "Clear all".
  - Show the filter type ("Width: 90cm") only where the value alone is ambiguous.
  - Phone: either a horizontally scrolling row with a visible cut-off chip and a count, or stacked
    rows.
  - **Taken:** value-only chips ("Remote", "€120k+") with the type in the accessible name; "Clear
    all"; direction A stacks the chips on phone, direction B shows a count plus the values in one
    button. Neither uses the scrolling row: it hides filters, and a hidden salary floor silently
    removes more than half of the corpus (spec §7).
- eBay Playbook, filtering patterns (**summary**):
  <https://playbook.ebay.com/design-system/patterns/filtering-patterns>
  - Chips for the few high-priority filters, a sheet for the rest. **Taken:** direction B's phone sheet.
- W3C ARIA Authoring Practices, disclosure pattern (**read**):
  <https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/>
  - **Taken:** direction A's chip editor is a disclosure (a button with `aria-expanded` and a region
    in the flow), not a popover. No focus trap and no positioning code.

### Empty and error states

- Baymard, "No results page" (**read**): <https://baymard.com/blog/no-results-page>
  - A "no results" page is a dead end unless it offers ways back; search tips alone fall short.
    Users hesitate to remove terms themselves, so the page should propose the change.
- Maersk Design System, "Handling no results" (**summary**):
  <https://designsystem.maersk.com/guidelines/search-filter-and-sort/handling-no-results/>
  - Where possible, say how many results each loosened filter would add.
  - **Taken:** the empty state lists one button per way out ("Include jobs with no salary",
    "Remove '€200k+'", "Clear all filters"). **Not taken:** the counts. Each count is one more
    query, and plan PR 7 gives the page no extra queries. Flagged in the PR as an option.
  - Specific to this product: with vector search, zero results can only come from the filters
    (the nearest neighbours of any sentence always exist). So the empty state says that rewording
    will not help, which a keyword search could not say.

### Salary and location

- Indeed, "Pay transparency by the numbers" (**summary**):
  <https://www.indeed.com/lead/report-pay-transparency-by-the-numbers>
  and SHRM, "Workers unlikely to apply to a job without a pay range" (**summary**):
  <https://www.shrm.org/resourcesandtools/hr-topics/compensation/pages/workers-unlikely-to-apply-to-a-job-without-a-pay-range.aspx>
  - Job seekers treat a missing pay range as a signal. **Taken:** a job with no salary says "Not
    published in the ad" in the same place the salary would be, never a blank; and the "no salary"
    checkbox sits in view next to the chips.
- I found no usable research on showing converted salaries. **Own decision:** the published
  string comes first, unchanged ("$95 – $120 an hour"); the EUR/year figure follows, marked "≈",
  rounded to thousands, with the assumption when there is one ("at 2,080 hours"). It is omitted
  when the ad is already in euros a year.
- **Own decision:** location is shown as published, and the derived workplace is a separate tag
  beside it. "Remote (EU)" and the tag "Remote" look redundant, but spec §17 rates a wrong
  location filter as the most likely failure, and keeping the employer's words apart from our
  reading of them is how a visitor catches it. A missing workplace is a dashed tag, "Workplace not
  stated", not an absence.

### Showing retrieval internals

- Algolia `getRankingInfo` (**summary**):
  <https://www.algolia.com/doc/api-reference/api-parameters/getRankingInfo>;
  Elasticsearch explain API (**summary**):
  <https://www.elastic.co/search-labs/blog/elasticsearch-scoring-and-explain-api>;
  Meilisearch, "Interpreting ranking scores" (**read**):
  <https://www.meilisearch.com/docs/guides/relevancy/interpreting_ranking_scores>
  - Every engine keeps the per-result breakdown behind an opt-in flag and treats it as a debugging
    view. Meilisearch suggests at most a relevancy badge for end users.
- Elastic Search Labs, RAG app UI (**read**):
  <https://www.elastic.co/search-labs/blog/chatgpt-elasticsearch-rag-app-ui>
  - Separate panels for the retrieved documents and for the prompt sent to the model.
- GOV.UK Design System, details component (**read**):
  <https://design-system.service.gov.uk/components/details/>
  - Use it for information only some users need. Caveat from their research: some users do not
    click it because they expect to leave the page.
- **Taken:** internals are opt-in and collapsed in both directions (spec §3.1). The collapsed
  control says what is inside ("filters, keywords, ranks, timings, cost"), which answers the
  GOV.UK caveat. Both directions use a native `<details>`.
- **The real design question** is where the per-job numbers go once the panel is open: in one
  table inside the panel (A), or on each card next to the excerpt they explain (B). The mocks
  show both.
- Raw RRF scores (0.0325, 0.0323) mean nothing to a newcomer, so the panel always shows the two
  ranks beside the score and states the formula in one line.

### Accessibility numbers

- WCAG 2.2, 2.5.8 Target Size (Minimum), AA: 24 × 24 CSS px; 2.5.5 (Enhanced), AAA: 44 × 44
  (**read**): <https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html>
  - The brief asks for 44 px, which is the AAA size. Every control in the mocks meets it at both
    widths (measured, `07-search/checks.txt`).
- WCAG 2.2, 1.4.3 Contrast (Minimum), AA: 4.5:1 for normal text (**read**):
  <https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html>; and 1.4.11 Non-text
  Contrast, AA: 3:1 against adjacent colours, focus indicators included (**read**):
  <https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html>
  - **Taken:** one focus colour, a mid-tone blue (`#2E6FF2`), that keeps 3:1 against the page, the
    raised surfaces and the solid dark or light buttons in both themes, instead of one ring colour
    per theme.
- Modern Font Stacks, CC0 (**read**): <https://modernfontstacks.com/>. The serif stack in direction
  A (Charter, Bitstream Charter, Sitka Text, Cambria) is its "transitional" stack. System fonts
  only: no font files, no third-party requests (spec §11).

## The two directions, and how each stretches to the later screens

**A, "Page".** One reading column. The typeface says whose words you are reading: serif for the
employer's ad (title, company, location, salary as published, excerpts), sans for this site
(labels, our conversions, our tags, buttons), mono for the machine (JSON, ranks, timings). The
only colour is the highlighter on matched words. Editors open in the flow; nothing floats.

**B, "Bench".** Cards on a grey canvas, facts in aligned columns, filters in a popover (desktop)
or a sheet (phone). Colour has one meaning: blue is vector search, amber is text search. With the
panel open, each card carries its own rank readout.

| Later screen | A, "Page" | B, "Bench" |
|---|---|---|
| `/match` (spec §3.2) | Strong fit. A reason pairs a CV fact (sans) with a requirement quoted from the ad (serif, numbered); text with no citation stays in sans with an "uncited" mark. The provenance rule is already the page's grammar. | Works as verdict cards. The cited / uncited difference needs a new device (a badge or a tint), because B has one typeface for all prose. |
| `/eval` (spec §3.3) | Tables set like the panel's (sans labels, mono numbers). Plain but complete. | Strong fit. Rows for vector, text and hybrid reuse the blue / amber code, and the per-query ranks reuse the rank lanes. |
| `/about` (spec §3.4) | Prose in the reading column. Nothing new needed. | Prose in one card. Nothing new needed. |
| The match "under the hood" (post-launch) | The same `<details>` panel with new sections. | The same side panel; the chunks given to the model could sit on each job card. |

Both share the token names for type, space and shape (`--text-*`, `--space-*`, `--radius*`,
`--tap`), so whichever is picked, the handoff maps to CSS custom properties one to one.

---

## Round 3: what "great in 2026" looks like, measured

Written 2026-12-12 for the three directions in [`07-search/round-3/`](07-search/round-3/index.html).

**Method.** Every site below was loaded on 2026-12-12 between 20:08 and 20:10 UTC with Playwright
(Chromium, 1280 px and 390 px, light and dark colour scheme, signed out, no cookies). For each page a
script read the computed styles of the rendered elements: font families and sizes, letter-spacing,
the colours in use, transition durations, radii, how many elements carry a shadow, and what `/`,
Cmd+K and the first Tab do. Numbers in the tables are those readings, not impressions. The
screenshots I looked at stayed in a scratch folder; none is committed, and nothing here quotes a
site's copy.

### Product and developer sites that set the bar

| Site | What makes it feel current (measured) | We take | We leave |
|---|---|---|---|
| [linear.app](https://linear.app) | The hero is the product's own UI, not an illustration. One display size (44 px, weight 590, tracking -1%), body at 13 to 15 px. State changes run 100 to 160 ms. Cmd+K opens a palette. Mono (a second family) only for data. Dark only. | Product as hero; short transitions; mono for data only | Its font (Inter), its pill buttons, a dark-only site |
| [vercel.com](https://vercel.com) | 64 px display at weight 400 with -6% tracking; two greys carry all text (8 colours in the whole viewport); `#FAFAFA` page, pure black in dark; 100 and 150 ms on everything; 2 of 14 sampled controls have a shadow. | Two greys and no more; weight 400 to 600 for display, never heavy; hairlines | Pure-black dark theme; tracking that tight on a text face not drawn for it |
| [stripe.com](https://stripe.com) | A light weight (300) at 48 px; tabular figures on 65 elements; 4 px radii everywhere; none of 77 sampled controls has a shadow; a 3 px focus ring. Larger moves ease over 300 ms. Light only. | Tabular figures wherever numbers line up; one radius; a thick, obvious focus ring | 300 ms eases (too slow for a search tool); gradients |
| [resend.com](https://resend.com) | A serif display (96 px) on black, a sans for prose, and a mono for every piece of data (2,357 mono characters on the home page). 150 to 200 ms. Cmd+K. Dark only. | Three voices with three jobs: this is where Margin's "typeface says who is speaking" comes from | Serif as decoration; black background |
| [tailwindcss.com](https://tailwindcss.com) and [its docs](https://tailwindcss.com/docs/installation) | 96 px at -5% tracking; mono labels in small caps above sections; one 150 ms curve for everything; `/` and Cmd+K both focus search, and the key is printed in the box; dark theme has 42 rules of its own and a blue-tinted near-black, not `#000`. | The printed key hint; one duration; a tinted dark | Utility-class labels as ornament |
| [planetscale.com](https://planetscale.com) | The whole site is one monospaced size (16 px); hierarchy is weight alone; zero radius, zero shadows, 8 colours; `#FAFAFA` / `#111` themes. | Proof that restraint reads as confidence; Trace's flat, square surfaces | All-mono prose: hard to read at length, and job ads are prose |
| [raycast.com](https://www.raycast.com) | 29 `<kbd>` elements on the home page: the keyboard is the brand. 300 ms eases. Dark only. | Keys shown as keys | Glow, glass, 300 ms |

### Search and results interfaces

| Site | What it does well (measured) | We take | We leave |
|---|---|---|---|
| [docs.stripe.com](https://docs.stripe.com) | `/` opens one dialog that both searches and answers, with suggestions before you type; 100 ms. | Suggestions before typing (our example queries) | A modal: our results are the page |
| [github.com/search](https://github.com/search?q=reciprocal+rank+fusion&type=repositories) | Facets with counts on the left; matched words in bold; the result count and the time it took printed above the list; a line telling you `/` focuses search. On a phone the first result starts near 145 px because filters hide behind a button. | Count plus time; matched words marked; the key hint | Hiding filters on phones: our chips are the explanation, so they stay visible |
| [hn.algolia.com](https://hn.algolia.com/?q=reciprocal+rank+fusion) | Count and time to the millisecond; matched terms highlighted; very dense rows; 100 ms. | Honest speed numbers | Its density: no room for an excerpt |
| [exa.ai](https://exa.ai) | A live search demo is the hero. One saturated blue covers the page; 11 px mono labels; zero radius. | The demo as hero; mono labels for machine output | A full-bleed colour field under long reading |
| [perplexity.ai](https://www.perplexity.ai) (signed out) | One input and nothing else; a 2 px focus ring in the one accent; 5 colours in view; a designed dark (`rgb(21,23,27)`). | One input as the home page | Answer-first layout: we return jobs, not prose |
| [kagi.com](https://kagi.com) (landing only; results need an account) | Example searches as chips; a 3 px amber focus ring. | Example queries that teach what the engine can do | Nothing else was visible |

### Job search

| Site | What it does well | We take | We leave |
|---|---|---|---|
| [workatastartup.com](https://www.workatastartup.com) | The home page is one sentence and one input asking you to describe the role; category pills below. | "Describe the job" as the whole home page | Sign-in before results |
| [stripe.com/jobs/search](https://stripe.com/jobs/search) | A hairline table: title, team, location. No cards, no logos, no badges. | Rows and rules instead of boxed cards (all three directions) | No excerpt, no salary |
| [Google Careers](https://www.google.com/about/careers/applications/jobs/results) | The count above the list; filters as accordions on the left; each card lists qualifications as bullets. On a phone the first title is near 197 px with filters behind an icon. | The count as the list's heading | Filters hidden on phones; long bullet lists per card |
| [jobs.ashbyhq.com/ashby](https://jobs.ashbyhq.com/ashby) | The plain Ashby board our jobs come from: text first, one accent. | Parity of facts: title, team, location, workplace, as the ad gives them | Its look (we must not pass for Ashby) |
| [linear.app/careers](https://linear.app/careers) | Roles as a typographic list grouped by team. | Grouping without boxes | Nothing |

Two I loaded as counter-examples: [remoteok.com](https://remoteok.com) (emoji markers, promoted rows
in yellow, a shadow on everything) and [ycombinator.com/jobs](https://www.ycombinator.com/jobs)
(cream page with a serif display, the "generated" look the brief warns about).

### What could not be loaded

| Site | What happened |
|---|---|
| duckduckgo.com results | Redirected to an error page (418) |
| search.brave.com | 429, bot check |
| npmjs.com search | 403, bot check |
| levels.fyi/jobs | 403 |
| welcometothejungle.com | 403 |
| hnhiring.com | 403, security check |
| indeed.com | 403, blocked |
| linkedin.com/jobs (guest) | Loaded, but a sign-in wall covers the results |
| wellfound.com/jobs | Loaded behind a cookie wall; only the two-field search was visible |
| kagi.com results | Needs an account; landing page only |

So the job-search group rests on five sites, and nothing here is claimed about the blocked ones.

### Synthesis: ten patterns that separate "great in 2026" from "fine"

1. **The product is the first thing you see.** A working input or the real interface sits above the
   fold; there is no illustration standing in for it (Linear, Exa, Perplexity, Work at a Startup).
2. **One large, tight display size; everything else small.** 44 to 96 px at weight 300 to 600 with
   -1% to -6% tracking, then 13 to 16 px for the rest. Hierarchy comes from size and weight, not
   from boxes or colour.
3. **Two greys and one accent, and the accent has one job.** 5 to 12 colours in a whole viewport on
   the best sites; 20 or more on the busy ones.
4. **Hairlines and tone steps, not shadows.** Stripe 0 of 77 controls, PlanetScale 0 of 9, Vercel
   2 of 14. Radii are small (0 to 8 px) and one per site.
5. **A monospaced voice for what the machine says.** Counts, timings, labels, keys and code are in
   mono with tabular figures; prose never is (PlanetScale is the exception and pays for it).
6. **One strong left edge.** Headlines, inputs and lists hang from the same x; centred layouts are
   rare outside single-input home pages.
7. **Speed is shown and felt.** State changes take 100 to 160 ms; the count and the time taken are
   printed (GitHub, HN search). 300 ms survives only for large reveals on marketing pages.
8. **The keyboard is a first-class path, and the page says so.** `/` or Cmd+K on 6 of 13; the best
   print the key in the search box.
9. **Dark is a second palette, not an inversion.** Tinted near-blacks, ink below pure white, the
   accent re-tuned for the dark ground (Tailwind, Perplexity, PlanetScale).
10. **Rows, not cards, and the first result is high.** The good job lists are hairline rows; on a
    phone the first result starts at 145 to 200 px, which those sites buy by hiding filters. We keep
    the chips visible, because they are part of the explanation, and land at 304 to 400 px.

### The CTO's hypotheses, tested

| Hypothesis | Verdict | Evidence |
|---|---|---|
| The product is the hero | Holds | Pattern 1 |
| Type does most of the work | Holds | Pattern 2; PlanetScale builds a whole site from one size |
| One sharp accent on calm neutrals | Holds, with one exception | Pattern 3; Exa uses one colour as the whole field, which still is one colour |
| Hairlines over shadows | Holds | Pattern 4; Linear's "shadows" are 1 px inset lines |
| Data in mono, tabular | Holds | Pattern 5 |
| Interactions under about 150 ms | Holds for state changes only | Linear, Vercel, Tailwind, GitHub and HN are at 100 to 160 ms; Stripe, Raycast and Perplexity ease larger moves over 300 ms |
| Keyboard-first | Half holds | 6 of 13 sites answer `/` or Cmd+K; only 2 print the hint. Worth doing because it is rare, not because it is standard |
| Dark mode designed, not inverted | Holds where dark exists | Pattern 9. But 3 of the 7 craft sites are dark only and 1 is light only: a designed pair is above the bar, not at it |

### What the three directions do with this

All three follow patterns 1, 4, 5, 6, 7, 8 and 9: a working search on the home page, rules instead of
shadows, mono for machine output, one left edge, transitions of 90 to 140 ms, `/` `j` `k` `e` with a
printed hint, and a dark palette of its own. None uses Inter, which five of the seven craft sites
use: it is excellent and it is everywhere, so it cannot be what makes this site look considered.
They differ in where the explanation lives:

- **Margin** takes pattern 5 furthest. Three typefaces, three speakers: the ad is quoted in a serif,
  the site speaks in a sans, and the machine annotates in blue mono in the margin. The explanation is
  always visible on a wide screen and one tap away on a phone.
- **Trace** takes patterns 3 and 10 furthest. A dense instrument: graphite neutrals, one signal
  yellow, a status strip that states mode, time and count, rows instead of cards, and an inspector
  that explains the selected row.
- **Braid** makes the retrieval itself the picture. Two inks, one per search; the two ranked lists
  sit either side of the results and strands show how they merged. It is the only direction where
  the signature is visible before reading a word.
