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
