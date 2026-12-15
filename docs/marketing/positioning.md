# Positioning

Seeded by the CMO on 2026-12-15 from `docs/spec.md` §1–3, §11, `docs/product/vision.md` and the
factory log. Revenue is off the table (CLAUDE.md: everything free), so this positions for **use**
and for **the people Rúben applies to**.

## Who it's for

1. **Hiring managers for AI-engineering roles, and Ashby (from 2027-01-26).** They give it a few
   minutes. They need to see, in one visit: real data, an answer they can check, a measured eval.
   They are the goal; the other two audiences are the proof.
2. **Job seekers in tech, especially outside the US**, looking across many company boards at once.
3. **Engineers learning RAG**, who read the repository and its lessons.

## The problem, in their words

These are our words until a real user says theirs (*judgment*; replace after the first 5 tests in
`first-users.md`):
- Job seeker: "Every company has its own board and its own search box. I can't ask for 'remote, EU,
  staff backend, €120k+' across all of them."
- Job seeker: "Match tools give me a percentage. I can't tell why, or whether it's true."
- Hiring manager: "Everyone says they've built RAG. Show me one that runs on real data and tells me
  how well it works."

## One-line promise

**Search open jobs at thousands of companies in plain words, and see which ones fit your CV, with
every reason quoted from the ad.**

Short form (for a title): *Job search in plain words, with reasons you can check.*

## Proof (only what we can back on launch day)

| Claim | Source | Status |
|---|---|---|
| Real, daily-fresh jobs from public Ashby boards | Pilot crawl: 4,191 jobs at 179 boards (factory log, PR 4 pilot, *measured*); daily crawl PR 11b merged | Full-corpus numbers come from PR 11c; don't quote a total before then |
| Every reason in a match quotes the ad; uncited text is marked | spec §3.2; PR 10b merged with the real models | Built; needs the deployment |
| The retrieval eval is public, including what lost | spec §3.3, `docs/eval-results.md` | Real-data row arrives with PR 6b; until then say "eval on synthetic fixtures" |
| Your CV is not stored | spec §11 privacy table | Built as specified |
| Free, no account | spec §2 | True |
| A CV match costs us about $0.07 | PR 10b: $0.8736 for 12 matches (*measured*) | Use in build-in-public posts, not on the product page |

Not claims we can make: "every job" (launch covers the boards embedded by ~01-11, spec §17),
"nobody else can do this" (see below), any speed number before PR 13 measures production.

## Alternatives and the real difference

| Alternative | What it does (*observed*, from the CPO's 2026-12-15 check in `vision.md`) | Our checkable difference |
|---|---|---|
| Company boards on Ashby | One company at a time, keyword search | Thousands at once, filters read from a sentence |
| Jobright | CV → job match with a 0–100 score and fit/gap notes; US roles only ([jobright.ai](https://jobright.ai/ai-job-match)) | Reasons are quotations you can open; EU and remote filters; no account |
| Paid Ashby scrapers (e.g. [Apify](https://apify.com/hydrafetch/ashby-jobs-api)) | Raw cross-board data for developers | A finished product for candidates, free |
| LinkedIn / general boards | Huge, keyword + recommendations | Not claimed. We don't compete on breadth; we compete on checkable answers |

**What's ours, in one line:** the only reasons you see are ones you can check against the ad, and
the eval that says how well search works is public.

## Name

Undecided (spec §16: Rolefit, Quoted, Plainrole; none checked for trademark or domain). My pick is
**Quoted**: it *is* the difference (*judgment*). Checking domains costs nothing; buying one costs
money and needs the CEO. Not blocking: launch can run on the Vercel URL.
