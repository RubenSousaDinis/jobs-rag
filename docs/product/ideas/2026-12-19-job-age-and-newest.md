# Idea: show how old each ad is, and sort by newest

Date: 2026-12-19 · Proposed by the CPO unasked; the CEO accepted all five recommendations the same day.

## The problem
Someone applying to jobs wants open, recent ads: an ad posted a year ago is less likely to still be
hiring or to get a reply. Today the results list shows a posted date per card and offers a "posted
within" filter, but the default order ignores age and the page header says "today's open jobs", which
reads as "these were all posted recently".

## Evidence
- *Observed (our deployed app, 2026-12-18 acceptance walk):* top results included ads posted "8 months
  ago" and "over a year ago" under the "today's open jobs" wording.
- *Measured (spec §19, Q7, from the pilot corpus):* 12% of ads are older than 180 days.
- *Judgment:* applying to a stale ad costs the user time and makes the product look unmaintained.
  No user data yet; launch analytics (#148) will tell.

## Options
### A. Rank stale ads down in the default order only
- **Serves:** every searcher, with no new control. **Riskiest assumption:** a ranking penalty doesn't
  hurt relevance. **Smallest version:** an age penalty past 180 days. **Effort:** small.
- **In two weeks:** the eval's top-5 relevance does not drop.
### B. A "Newest" sort that reorders the relevant results
- **Serves:** people who check back for new jobs. **Riskiest assumption:** "newest" shows fresh *and*
  relevant jobs, not fresh noise. **Smallest version:** reorder the same result set by posted date.
  **Effort:** small–medium.
### C. Age label on old ads + honest header
- **Serves:** everyone, at near zero cost. **Riskiest assumption:** people notice the label.
### D. Don't build: rely on the existing "posted within" filter
- **Riskiest assumption:** people find and use the filter. Nothing in the UI tells them their results
  are old.

## Recommendation
A + B + C together, as one PRD (008). They share one input (the posted date) and each alone leaves a
gap: A without C hides why an ad ranks low; B without A leaves the default order stale. Medium
confidence. What would change the call: the eval shows A costs relevance, in which case A goes and B +
C ship.

## CEO's pick
2026-12-19: all five recommendations as proposed (newest reorders the relevant set; age label past 90
days; stale ads ranked down, not removed; header names the check date; ranked after #68, ships once
the crawler (#118) runs).
