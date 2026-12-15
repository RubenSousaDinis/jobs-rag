# PRD 002: CV match with cited reasons

Status: **built** (PRs 10a–10g); real calls measured on 5 synthetic CVs (10b: ~$0.07–0.09 and 15–18 s
a match). Open: the deployment (1b). Upgrades in PRD 005, the example in PRD 006. Spec §3.2, §9, §11.
Design: `design/10-match/handoff.md`.

- **User and job:** a job seeker pastes their CV to find which open jobs fit and **why**, with every
  claim about a job checkable against the ad's own words, so they decide where to apply without
  reading 50 ads.
- **Flow:**
  1. `/match`: a textarea (up to 15,000 characters), optional filter chips, a privacy note said before
     sending (not stored; sent to Anthropic and Voyage; contacts removed), and a button that shows
     matches left today.
  2. They submit. Three steps show progress: reading the CV, searching N jobs, writing the reasons,
     plus a line of what was removed (e-mails, phones, links).
  3. Result: up to 8 jobs, at most 2 per company, each with a verdict (strong / possible / stretch /
     not a fit), 2–4 reasons each with a numbered citation that opens the ad passage it quotes, 1–2
     gaps, and View ad / Apply.
  4. The footer names the model that answered (and a fallback if one did) and says the CV was not
     stored. A reload loses the result.
- **Acceptance criteria** (deployed app, 360 and 1280 px, light and dark, synthetic CVs from
  `fixtures/cv/`):
  - [ ] The backend-payments CV returns at least 3 jobs a backend or payments engineer would call
        relevant, within 30 s.
  - [ ] Every reason has a citation number; opening it shows a passage from that job's ad (or the
        site's facts, captioned as such). Spot-check 5: each passage supports its reason.
  - [ ] Any text about the ad with no citation is shown as uncited.
  - [ ] A CV in Portuguese gets an answer that cites the ads' original words.
  - [ ] A CV containing an e-mail and a phone number shows "removed before sending: 1 e-mail address
        · 1 phone number".
  - [ ] The 4th match from the same address that day is refused with when matches come back; the
        button said so before.
  - [ ] 15,001 characters is refused before sending, with the count.
  - [ ] Text that isn't a CV ("hello") gets the "could not read a CV" ending, not 8 random jobs.
  - [ ] View ad and Apply open the Ashby pages.
- **States:**
  - Empty form: the button disabled until there is text.
  - Loading: the three steps, each with its time.
  - Error: the CV could not be read; a fault of ours; the answer cut off (named in the section); the
    model fell back (named in the footer).
  - Degraded: the day's 30 matches or the $2 budget used up → "Today's matches are used up", when they
    come back, and the example match (PRD 006). Search service down → the match can't run, said so.
- **Out of scope:** file upload (PDF/DOCX), saving or sharing a result, accounts, applying for the
  user, cover letters.
- **After launch we'll know it worked when:** of matches that return jobs, at least 70% open a citation
  or an Ashby link (needs a count of clicks with no tracking; until the CTO says it's possible without
  a third-party script, we fall back to: the share of match calls ending "answered" ≥ 90% in
  `llm_usage`), and spend per answered match stays ≤ $0.10.
- **Issue:** #69
