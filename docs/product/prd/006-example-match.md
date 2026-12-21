# PRD 006: An example match anyone can see

Status: **proposed by the CPO, 2026-12-15**, ready for build unless the CEO vetoes. New; not in the spec.

## Why

- **Claim:** without this, most launch visitors never see the CV match, the feature that sets this
  product apart.
- **Evidence:** the match allows 3 a day per address and **30 a day in total** (`src/lib/limits/rules.ts`,
  *measured*), and the $2 day closes after about 20 answers at today's reservation (PR 10b, *measured*).
  A visitor who opens the link in the afternoon of launch day meets "Today's matches are used
  up" (*judgment*: any launch post sends more than 10–30 people). Someone without a CV to hand (most
  learners trying the app) can't try it at all (*judgment*).
- **Confidence:** high that the cap binds on launch day; medium that an example is enough to convey
  the feature. What would change my mind: launch traffic under 30 visitors a day.
- **Cost of being wrong:** building it costs ~0.5–1 day (*judgment*, the CTO estimates) and ~$0.08 a
  day. Not building it means the differentiator is invisible to most of the people the launch is for.

Options considered: (a) a fixed recorded example on the synthetic corpus: free, but its jobs are
invented and its links go nowhere; (b) **a synthetic CV matched once a day against the real corpus,
and that result shown to everyone**: real jobs, working links, ~$0.08 a day; (c) raise the caps: costs
money against a fixed $40 month and still runs out. Recommend (b), with (a) as the fallback when (b)'s
daily run failed.

- **User and job:** a visitor who can't or won't paste a CV (no CV to hand, out of matches, or just
  curious) wants to see what a match looks like on real jobs before deciding it's worth it.
- **Flow:**
  1. `/match` shows, under the form, "See an example: a synthetic backend engineer's CV, matched today".
  2. Opening it shows the CV text (synthetic, labelled as such) and the full match result in the same
     layout as a real match: verdicts, cited reasons, gaps, links.
  3. When today's matches are used up, the refusal links straight to the example.
  4. A line says when the example was made and that it uses an invented CV.
- **Acceptance criteria** (deployed app, 360 and 1280 px, light and dark):
  - [ ] From `/match`, one tap opens the example; it shows at least 3 jobs with cited reasons.
  - [ ] Its View ad and Apply links open live Ashby pages.
  - [ ] Its date is today or yesterday (UTC).
  - [ ] Viewing it does not use one of the visitor's 3 matches, and the button count does not change.
  - [ ] When matches are used up, the refusal has a link to the example.
  - [ ] The page says plainly the CV is invented.
  - [ ] Loading the example 20 times adds nothing to the LLM ledger.
- **States:** example missing (the daily run failed) → the fixed synthetic example, labelled "example
  on invented jobs"; first deploy before any daily run → same.
- **Out of scope:** letting visitors pick among several examples; sharing their own result.
- **After launch we'll know it worked when:** on days the match cap is reached, the example is opened
  more than the refusal is shown (counts without a third-party script; the CTO says how, or we drop
  this signal).
- **Issue:** #70
