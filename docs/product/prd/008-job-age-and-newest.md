# PRD 008: See how old each ad is, and sort by newest

Status: **CEO-approved 2026-12-19.** Brainstorm: `docs/product/ideas/2026-12-19-job-age-and-newest.md`.

## Why

- **Claim:** searchers waste applications on stale ads because nothing in the results tells them an
  ad is old, and the header suggests everything is fresh.
- **Evidence:** 12% of ads in the pilot corpus are older than 180 days (spec §19 Q7, *measured*); the
  deployed search showed "8 months ago" and "over a year ago" ads in its top results under "today's
  open jobs" (2026-12-18 walk, *observed*); stale ads get fewer replies (*judgment*).
- **Confidence:** medium. What would change my mind: after the daily crawler runs, under 3% of top-10
  results are older than 180 days.
- **Cost of being wrong:** ~1 small PR if we build it needlessly; launch users applying to dead ads if
  we don't.

- **User and job:** someone searching for jobs to apply to wants the ones that are open and recent, and
  wants to know at a glance which ads are old.

## Flow

1. The user searches as today. Results come in **Most relevant** order, where ads posted more than 180
   days ago rank lower than equally relevant newer ones. They are not removed.
2. Above the results, a two-option control: **Most relevant** (default) | **Newest**.
3. Choosing **Newest** reorders *the same set of relevant results* by posted date, newest first. It
   never brings in jobs that weren't relevant to the search. The choice survives paging, filter changes
   and a page reload (it is part of the address, so a shared link keeps it).
4. Every result card shows when it was posted. Ads posted more than 90 days ago show a muted label in
   words: "Posted 8 months ago". Ads 90 days old or newer show the posted date as today.
5. The header that said "today's open jobs" says "Open jobs, checked <date>": the date the boards
   were last read, which is not the date ads were posted.

## Acceptance criteria (deployed app, 360 and 1280 px, light and dark)

- [ ] A search shows **Most relevant | Newest**, with Most relevant selected by default.
- [ ] Choosing Newest shows the same jobs as Most relevant (same count, same IDs on the first pages
      checked), ordered by posted date, newest first.
- [ ] Newest does not bring in an off-topic job: on "senior Go backend engineer, remote", the first 10
      under Newest are all backend roles.
- [ ] Reloading the page, changing a filter chip, or opening the copied address keeps Newest.
- [ ] A card for an ad older than 90 days shows "Posted N months ago" (or "over a year ago") in muted
      text; a card under 90 days shows its date with no age label.
- [ ] Under Most relevant, for a broad query ("product designer"), ads older than 180 days don't
      appear above newer ads that the eval judges equally relevant (CTO picks the check; at minimum,
      fewer >180-day ads in the top 10 than before the change on the same query).
- [ ] The header reads "Open jobs, checked <date>" and that date matches the last crawl.
- [ ] The control is reachable and operable by keyboard, announces the selected option to a screen
      reader, and each option has a 44 px hit area at 360 px.
- [ ] The eval's top-5 relevance **for gold answers posted 180 days ago or less** does not drop versus
      the last saved run (CTO's evidence in the PR).
      *Amended on 2026-12-24 **after** seeing the result (recall@5 51 → 50 of 57, MRR 0.904 → 0.844).
      The original bar covered every gold answer, and the change did not meet it. The CPO's
      reason: the old wording contradicted the feature, because the gold set ignores age and every
      answer that moved down is older than 180 days, which is what the rank-down is for.*

## States

- **Empty:** no results → no sort control (the existing empty state shows).
- **Loading:** switching sort shows the same loading state as a new search; the control stays where it
  is.
- **Error:** the existing search error; the selected option is kept for the retry.
- **Degraded:** a job with no posted date sorts last under Newest and shows no age label.
- **Stale corpus:** if the last crawl is more than 48 h old, the header's date shows it as is (no
  "today"). Freshness itself is PRD 004's.

## Test seams (agreed with the CTO at planning)

The ordering rule (relevant set → by posted date, missing dates last) and the age-label rule (90-day
threshold, words) are testable without the UI; the ranking-down past 180 days is measured by the eval.

## Out of scope

- Filtering by age (the "posted within" chip already does it).
- Hiding or removing stale ads.
- Sorting by salary or company.
- A "new since your last visit" view (no accounts, no cookies; spec §11).

## After launch we'll know it worked when

Fewer than 10% of top-10 results under Most relevant are older than 180 days (measured on the
eval queries against the live corpus, one week after launch), and the eval's top-5 relevance **for gold
answers posted 180 days ago or less** is no lower than before (amended on 2026-12-24, as above).

## Order

Ranked after #68 (search acceptance) and before launch polish. Ships once the daily crawler (#118)
runs: before that, every age shown is days out of date.

## Issue

#166
