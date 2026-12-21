# Positioning

Seeded by the CMO on 2026-12-15, reworked against career-ops 2026-12-20 (#122), from `docs/spec.md` §1–3, §11, `docs/product/vision.md` and the
factory log. Revenue is off the table (CLAUDE.md: everything free), so this positions for **use**
and for **learners and job seekers**.

## Who it's for

1. **Engineers learning RAG** (learners and builders), who read the repository and its lessons and
   try the live app. They give it a few minutes. They need to see, in one visit: real data, an answer
   they can check, a measured eval. The project exists mainly for them.
2. **Job seekers in tech, especially outside the US**, looking across many company boards at once.

(Reordered 2026-12-21 by CEO directive #217, which dropped Rúben's own job applications as a goal.
The CMO owns this list and should review the reframing.)

## The problem, in their words

These are our words until a real user says theirs (*judgment*; replace after the first 5 tests in
`first-users.md`):
- Job seeker: "Every company has its own board and its own search box. I can't ask for 'remote, EU,
  staff backend, €120k+' across all of them."
- Job seeker: "Match tools give me a percentage. I can't tell why, or whether it's true."
- Learner: "Everyone says they've built RAG. Show me one that runs on real data and tells me
  how well it works."

## One-line promise

**Search open jobs at every Ashby company in plain words, in your browser, and see which fit your
CV: every reason is a sentence from the ad, shown where it sits.**

Short form (for a title): *Job search in plain words, with reasons you can check.*

For someone who knows career-ops (one line, launch copy and Show HN comments):
*career-ops runs your applications from your terminal. jobs-rag is the step before: no setup, search
every Ashby board by meaning, and every reason is a sentence the ad really says.*

## Against career-ops (#122, 2026-12-20)

career-ops ([repo](https://github.com/career-ops-hq/career-ops), ~89k stars, MIT, *observed*
2026-12-17/18) is the product our launch audience already knows. Facts from
`docs/research/2026-12-18-how-competitors-match-cvs.md` (*observed*, with links there):

| | career-ops | jobs-rag |
|---|---|---|
| Who it serves | People running an AI CLI (Claude Code, Codex…) who'll configure files and pay their own model, managing a whole application pipeline | Anyone with a browser, at the "what's worth applying to?" step |
| Setup | CLI, model, `cv.md`, `portals.yml` | None. No account, no key |
| Finding jobs | Scans the boards you list, filters by title words; opt-in shared Map | Searches all Ashby boards we crawl, by meaning, filters read from a sentence |
| Match | LLM prompt, 1–5 holistic score, one ad at a time | Retrieval over the corpus, then a match answer per job |
| Quotes | The prompt asks for verbatim ad quotes; the eval checks only one field (comp) | Reasons cite the stored ad sentence through the API's citations; the page shows that sentence in its passage; text with no citation is marked "uncited" (`src/lib/llm/match/parse-answer.ts`) |
| Eval | Model-agreement (does model X agree with a reference score) | Public retrieval eval on real ads, including what lost (`/eval`) |
| Coverage | Any configured ATS (Ashby, Greenhouse, Lever, more) | Ashby only. Narrower |
| Cost to user | Free software; user pays the model | Free; capped by our budget (30 matches a day across everyone) |

**Who wins where (*judgment*, medium confidence):** career-ops wins for a power user applying in
volume across many ATSs. We win for someone who wants to look before committing to a setup, and
for anyone who wants to check a reason in one click. Changes my mind: career-ops users in our tests
saying they'd never open a web page for this.

**So we position as the complement, not the rival.** Fighting an 89k-star project for its own
users on launch day loses (*judgment*). Saying "use both" is true, costs nothing, and makes its
audience curious instead of defensive.

**Do not claim** (each is false or unproven today):
- That pairing an ad quote with a CV line is our idea. career-ops Block B does it (*observed*).
- That Ashby coverage is unique. career-ops reads the same public API (*observed*).
- That our match is more accurate. Nobody, us included, has measured that.
- That quotes are "verified" in a way beyond what's built: say "cited by the API from the stored ad,
  shown in place", not "fact-checked".
- That we cover every job, or every ATS.

## Proof (only what we can back on launch day)

| Claim | Source | Status |
|---|---|---|
| Real, daily-fresh jobs from public Ashby boards | Full crawl 12-15: 57,536 jobs; 486,137 chunks embedded 12-17 (factory log, *measured*); daily crawl live | Quote the number from the home page's own count on launch day, not this file |
| Every reason cites a sentence of the stored ad; uncited text is marked | spec §3.2; PRs 10b, 10h, #71 shipped | Built and shipped |
| The retrieval eval is public, on real ads, including what lost | `/eval`, first real row 12-20 (PR 6d) | Live. Quote with its caveat (the 256-dim figure is a floor while 28 cards are ungraded, #192) |
| We don't keep your CV | spec §11; /about lists Anthropic's retention terms | Say "we don't keep", linked to /about; never "never stored" (CPO, #122) |
| Free, no account | spec §2 | True |
| A CV match costs us about $0.05–0.09 | PR 10b and later runs (*measured*) | Build-in-public posts only, not the product page |

Not claims we can make: "every job" (launch covers the boards embedded by ~01-11, spec §17),
"nobody else can do this", any speed number not measured in production.

## Alternatives and the real difference

| Alternative | What it does (*observed*) | Our checkable difference |
|---|---|---|
| career-ops | See the section above | No setup; search by meaning over all Ashby boards; reasons cited from the stored ad and shown in place; public retrieval eval |
| Company boards on Ashby | One company at a time, keyword search | Every board at once, filters read from a sentence |
| Jobright | CV match with a 0–100 score and gap notes; US roles only ([jobright.ai](https://jobright.ai/ai-job-match)) | Reasons are ad sentences you can see; EU and remote work; no account |
| LinkedIn, Indeed, Teal, Simplify | Checklists or keyword coverage; none quotes the posting (research note, 12-18) | Not breadth. Checkable reasons |
| Paid Ashby scrapers (e.g. [Apify](https://apify.com/hydrafetch/ashby-jobs-api)) | Raw cross-board data for developers | A finished product for candidates, free |

**What's ours, in one line:** no setup, search by meaning, and every reason is a sentence the ad
really says, with the eval public.

## Name

Undecided (spec §16: Rolefit, Quoted, Plainrole; none checked for trademark or domain). My pick is
**Quoted**: it *is* the difference (*judgment*). Checking domains costs nothing; buying one costs
money and needs the CEO. Not blocking: launch can run on the Vercel URL.
