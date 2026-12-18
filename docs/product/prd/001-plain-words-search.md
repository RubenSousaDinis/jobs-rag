# PRD 001: Plain-words search

Status: **built** (PRs 5–5f, 7, 9a–9c) on the pilot and local only. Open: real vectors (4c), the real
eval (6b), the deployment (1b). Spec §3.1. Design: `design/07-search/handoff.md`,
`design/10-match/handoff.md` (the parsed-filters part).

- **User and job:** a job seeker (or a hiring manager trying the product) wants to find open jobs that
  match what they'd say out loud, such as "remote staff backend in the EU, €120k+", across every
  Ashby board, without learning each board's filters.
- **Flow:**
  1. Home: one search box, 4–5 example queries, "Match my CV", and the corpus line ("N jobs at M
     companies, updated <time>").
  2. They type a sentence and submit. The results page opens at a shareable URL.
  3. A chips row shows the filters read from the sentence (workplace, countries/regions, salary floor,
     seniority, function, posted within), each marked as read from the sentence. A muted line names
     anything the sentence asked for that no filter covers ("Not filtered: visa sponsorship").
  4. One card per job: title, company, location and workplace, salary as published (plus EUR/year when
     it differs), posted date, 1–2 matching excerpts with the matched words marked, **View ad** and
     **Apply**, both opening the Ashby page. Copies that differ only by location show as one card with
     a location list.
  5. They remove or change a chip, or add one with "+ filter". The results update with no model call.
  6. The footer says how many jobs matched and how long it took. "Under the hood" (closed) explains how
     this result was produced.
- **Acceptance criteria** (deployed app, 360 and 1280 px, light and dark):
  - [ ] The home page's corpus line shows a job count within 5% of the last crawl's and an "updated"
        time under 36 hours old.
  - [ ] Each example query returns at least 5 jobs whose cards visibly fit the query.
  - [ ] "remote backend engineer in Germany over €100k" shows chips for workplace, country, salary floor
        and function, and every card on page 1 is consistent with them (or says "no salary published").
  - [ ] "senior designer, visa sponsorship" shows "Not filtered: visa sponsorship".
  - [ ] Removing a chip changes the results and the URL; reloading that URL shows the same results.
  - [ ] Opening the shared URL in a private window shows the same chips and results.
  - [ ] View ad and Apply open the matching Ashby job page.
  - [ ] A search by meaning with no shared keyword ("help companies pay their suppliers") returns
        payments or fintech roles in the top 5.
  - [ ] No horizontal scroll at 360 px; every control reachable by keyboard; text readable in dark mode.
  - [ ] "Under the hood" opens and names the filters, the two searches and the timings.
- **States:**
  - Empty (no match): says no job matched these filters and suggests removing the narrowest chip.
  - Loading: the "reading your sentence, then searching" line for the second the parse takes.
  - Sentence not read (model down, budget out, 30/hour reached): unfiltered results with manual chips
    and a notice that names why.
  - Embeddings unavailable or 120/hour reached: words-only results, named on the page.
  - Search service down: an error page that says the search is unavailable, with no stack trace.
- **Out of scope:** conversational follow-up, saved searches, alerts, accounts, our own job pages,
  other ATSs.
- **After launch we'll know it worked when:** at least 300 searchers in the first 10 days (vision), and
  under 20% of searches on a sample day end with zero results (measured from the service's logs, which
  keep counts only; the CTO confirms that count exists or adds it).
- **Issue:** #68

## Amendment 2026-12-18: the home page says why us (CEO's OK)

- **Problem:** the first screen explains how the ranking works ("see why each result ranked where it
  did", plus a score formula) but not why a job seeker would use this instead of career-ops, Jobright or
  LinkedIn. The CV match, where the edge is, is one link under the search box, below the fold at 360 px.
  Ashby is named only in the footer. Evidence: `docs/research/2026-12-18-how-competitors-match-cvs.md`.
- **What the first screen must say** (the wording is the CMO's, #122):
  1. What: every open job at companies hiring on Ashby, searchable in plain words, by meaning.
  2. The edge: paste your CV, and every reason quotes the exact sentence of the ad, checked against
     the ad and one tap from it. (career-ops also pairs quotes with CV lines but never checks them, so
     the word "checked" carries the claim.)
  3. No sign-up, free, and your CV isn't stored. Only claim what /about already states.
- **Acceptance criteria** (deployed app, 360 and 1280 px, light and dark):
  - [ ] At 360 × 740, without scrolling: the search box, the way into the CV match, and the line naming
        the edge are all visible.
  - [ ] The CV match entry shows a real example of a quoted reason (from the example match, never an
        invented quote presented as real).
  - [ ] "Ashby" appears on the first screen as the data source, worded so it doesn't suggest a
        partnership.
  - [ ] The score formula is not on the first screen; the "why it ranked" note stays one tap away.
  - [ ] Every claim on the first screen is true on the deployed app that day (free, no sign-up, the CV
        isn't stored, the corpus count and the "updated" time).
  - [ ] A 5-second test with 5 people (CEO-run, after the build): at least 4 can say what it is and
        one reason to use it over what they use now. Measured, not a gate on shipping.
- **Out of scope:** the results and match pages, a new brand, and any claim about competitors on the page.
