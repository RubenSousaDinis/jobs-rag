# jobs-rag: product vision

Seeded by the CPO on 2026-12-15 from `docs/spec.md` §1–3, §11 and `docs/plan.md`. The spec stays the
source for how things are built; this file owns who it's for, what success is, and the order of work.

## Who it's for, in order

1. **Engineers learning RAG** (learners and builders) who read the repository and its lessons
   (spec §20), and try the live app to see what the lessons built. They spend a few minutes, on a
   phone or a laptop. They need to see, in one visit, a real RAG product that works on real data, a
   cited answer they can check, and a measured eval. The project exists mainly for them.
2. **Job seekers** who want to search open jobs at companies that use Ashby in plain words
   ("remote staff backend in the EU, €120k+"), or paste a CV and see which jobs fit and why, with every
   reason quoted from the ad. They are the reason it's useful, and the proof it works.

(Reordered 2026-12-21 by CEO directive #217: the first audience used to be people reviewing Rúben's
own job applications. The CPO owns this list and should review the reframing.)

## The problem

Company job boards are separate and keyword-only. Searching across thousands of them by meaning, with
filters read from a sentence, isn't something a candidate can do on the boards themselves.

What already exists (*observed*, 2026-12-15), and so what's ours:
- **Jobright** matches a CV to open jobs and explains fit and gaps, with a 0–100 score, but lists US
  roles only ([jobright.ai/ai-job-match](https://jobright.ai/ai-job-match),
  [App Store](https://apps.apple.com/app/id6738236788)). Reviewers mention the match percentage and the
  missing keywords ([G2](https://www.g2.com/products/jobright/reviews)); we found no mention of
  reasons quoted from the ad.
- Paid scrapers already return Ashby jobs across boards
  ([Apify](https://apify.com/hydrafetch/ashby-jobs-api)), so cross-board Ashby data alone isn't new.
- **So what's ours:** every reason is a quotation you can open and check, EU and remote filters work
  outside the US, and the eval is public, including what lost. The spec's "nobody can ask…" (§1) is
  too strong; positioning goes to the CMO with this note.

## What success looks like

**The number:** **300 searchers in the first 10 days after launch (2027-01-15 → 01-24)**, counted as
the sum of each day's distinct rate-limit keys for `search`. A target, set by judgment, not a forecast.
It stands in for the real goal: enough people use it that it reads as a live product that others
can learn from and use. The salt rotates daily (spec §11), so this sums daily counts and can count one
person twice. Accepted: we add no tracking to get a better number.

Guardrails, each checked on launch day and on 01-26:
- **Fresh:** the home page's "updated" time is under 36 hours old.
- **Complete:** at least 90% of the listed boards answered in the last crawl (`crawl_runs`).
- **Correct:** the real gold set's recall@10 is on `/eval` (target set after the first row, PR 6b).
- **Matches people can see:** a visitor who arrives after the day's 30 matches are used up still sees
  a full example match (PRD 006).
- **Spend:** the LLM ledger stays under $40 for January.

## Priorities (open features, highest first)

| Rank | Feature | PRD | Why it's ahead of the next |
|---|---|---|---|
| 1 | Fresh corpus of every listed job, daily | [004](prd/004-fresh-full-corpus.md) | The critical path: the ~7-day embedding run has to start by 01-04, and every other feature shows its data |
| 2 | Plain-words search | [001](prd/001-plain-words-search.md) | Everyone who visits uses it; it's built and needs the real deployment and real vectors |
| 3 | CV match with cited reasons | [002](prd/002-cv-match.md) | The differentiator; built, needs the deployment |
| 4 | An example match anyone can see | [006](prd/006-example-match.md) | 30 matches a day across the whole internet: most launch visitors would never see the differentiator without it |
| 5 | The exact cited sentence and CV/Job pairs | [005](prd/005-cited-sentence-and-pairs.md) | Makes each reason checkable at a glance; it improves the match but doesn't unblock anything |
| 6 | CV upload (PDF), read in the browser | [002](prd/002-cv-match.md#pdf-upload-read-in-the-browser-amendment-91) | Removes the hardest step on a phone; ranked after 005 because the match is capped at 30 a day, so more starts matter less than better answers |
| 7 | Eval and about pages on real data | [003](prd/003-eval-and-about.md) | Built on the fixture; needs the real rows from 6b and the takedown contact |
| 8 | Public launch | [007](prd/007-public-launch.md) | The gate: last because it needs all of the above |

After launch, in this order (no issues yet): the match's "under the hood" panel (plan 15b), the
citation-support eval (14), streaming the match (15), a bot check on `/match` (17, sooner if the
ledger shows abuse), `function` by Haiku (16), compare modes (18).
