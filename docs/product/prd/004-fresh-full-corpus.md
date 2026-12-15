# PRD 004: A fresh corpus of every listed job, daily

Status: **in progress.** Built: crawl, diff, delete (3), embed (4b), spend ceilings (11a), the daily
crawler and its alarm (11b). Running or next: the pilot embedding run (4c), the real eval that freezes
the chunk rules (6b), the deployment (1b), the full crawl and the ~7-day embedding run (11c), which must
start by **2027-01-04**. Spec §5, §6, decision 2.

- **User and job:** anyone searching wants the jobs they find to still be open, and wants to trust that
  "every listed job at Ashby companies" means every one, not a sample.
- **Flow:** no screen of its own. The user sees it as the home page's line "N jobs at M companies,
  updated <time>", as results that include jobs posted yesterday, and as no dead Apply links.
- **Acceptance criteria** (deployed app, any width):
  - [ ] The home page shows a job count and company count consistent with the last full crawl (within
        5%), and an "updated" time under 36 hours old on three days in a row.
  - [ ] Five jobs posted on Ashby boards in the last 48 hours (picked by hand from boards in the corpus)
        appear in search.
  - [ ] Ten Apply links picked at random from a broad search all open a live Ashby job page.
  - [ ] A job removed from its board no longer appears after the next daily crawl (check one).
  - [ ] A search by meaning works across the whole corpus, not only the pilot boards (a query that only
        a non-pilot company answers returns it).
- **States:**
  - Embedding still running at launch: every job is searchable by words (chunks are stored before their
    vectors); the by-meaning side covers the embedded part. The home page says how many jobs are
    searchable by meaning so far. Acceptable at launch; the run continues.
  - Crawl failed or stale: the alarm fires to the team; the home page's "updated" time shows the truth,
    never a fake time.
  - A board deleting more than 20% of its jobs at once: the guard holds them, so results don't vanish.
- **Out of scope:** other ATSs; jobs not listed on a board; deciding whether a job can hire in a given
  country beyond its tags.
- **After launch we'll know it worked when:** across 01-15 → 01-26, every day's crawl completes, the
  alarm never stays red for more than 24 hours, and Voyage's running total stays under 150M.
- **Issue:** #67
