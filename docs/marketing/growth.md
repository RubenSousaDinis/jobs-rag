# Growth

Seeded by the CMO on 2026-12-15. No revenue (CLAUDE.md), so the funnel ends in **return use** and,
for the real goal, **interviews**.

**Today: none yet.** The app is deployed (private), but searches aren't counted for growth yet and there are no outside testers.

## The north-star number

**300 searchers in the first 10 days, 2027-01-15 → 01-24** (CPO, `vision.md`): the sum of each
day's distinct rate-limit keys for `search`. Daily-rotating salt, so one person can count twice.

The number behind it: **interviews landed from applications citing jobs-rag, after 01-26.** Tracked
by hand by the CEO. Target: not set; judgment says even 1 is the win.

## Funnel

| Stage | Definition | How measured | Number |
|---|---|---|---|
| Visit | Loads any page, by path and referrer host | **Not tracked yet.** Server-side daily count, no IP, no cookie: #148 | — |
| Try: search | Distinct daily rate-limit keys that searched | Rate-limit counters (Postgres) | not live |
| Try: match | Distinct daily keys that ran a CV match | `llm_usage` rows of kind match | not live |
| Come back | Same person another day | **Can't be measured**: the salt rotates daily, by design. Accepted | — |
| Hits the wall | Days the 30 global matches run out | `llm_usage` count = 30 | not live |
| Repo | GitHub stars, forks, lesson page views | GitHub insights (free, public at launch) | repo private |
| Goal | Interviews where the interviewer saw it | CEO's own notes | — |

**Gap that matters:** with no visit count we can't tell "nobody came" from "they came and didn't
search". Cheapest privacy-respecting fix: a daily count of page loads by path, server-side, no IP,
no cookie (same shape as `query_cache`). The CEO approved reopening spec §11 (2026-12-18). Issue #148
asks the CPO for it, by referrer host too, live before 01-08 so testers give a baseline.

## Weekly targets

| Week | Target | Number that decides it |
|---|---|---|
| 12-14 → 12-20 | App reachable at a private URL | yes / no |
| 12-21 → 01-03 | 5 people from `first-users.md` ran a search and a match; 5 written reactions | count of replies |
| 01-04 → 01-14 | 10 testers; fixes from their notes merged | count; issues closed |
| 01-15 → 01-24 | 300 searchers (sum of daily keys) | rate-limit counters |
| 01-26 → | Applications sent with the link | CEO's notes |

## Experiments

| # | Hypothesis | Cost | Decides it | Result |
|---|---|---|---|---|
| 1 | 5 friendly testers find at least one job they'd apply to | ~5 CV matches ($0.35 est., from PR 10b's $0.073 each) + CEO's 5 messages | ≥ 3 of 5 say yes | not run |
| 2 | The launch post's first line names the cited reasons, not "RAG" | $0 | Click-through: not measurable without visit counts; use searchers on the day | not run |
