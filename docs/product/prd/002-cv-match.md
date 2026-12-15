# PRD 002: CV match with cited reasons

Status: **built** (PRs 10a–10g); real calls measured on 5 synthetic CVs (10b: ~$0.07–0.09 and 15–18 s
a match). Open: the deployment (1b). Upgrades in PRD 005, the example in PRD 006. **Amended
2026-12-15 (CEO decision, #91): PDF upload, read in the browser** (section "PDF upload" below). Spec §3.2, §9, §11.
Design: `design/10-match/handoff.md`.

- **User and job:** a job seeker pastes their CV, or picks its PDF, to find which open jobs fit and **why**, with every
  claim about a job checkable against the ad's own words, so they decide where to apply without
  reading 50 ads.
- **Flow:**
  1. `/match`: a textarea (up to 15,000 characters) with "or choose a PDF", optional filter chips, a privacy note said before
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
- **Out of scope:** DOCX and other formats, OCR of scanned PDFs, sending the file to the server, saving or sharing a result, accounts, applying for the
  user, cover letters.
- **After launch we'll know it worked when:** of matches that return jobs, at least 70% open a citation
  or an Ashby link (needs a count of clicks with no tracking; until the CTO says it's possible without
  a third-party script, we fall back to: the share of match calls ending "answered" ≥ 90% in
  `llm_usage`), and spend per answered match stays ≤ $0.10.
- **Issue:** #69

## PDF upload, read in the browser (amendment, #91)

- **Why:** copying text out of a PDF is awkward, and on a phone close to impossible; every CV matcher
  we looked at takes a file (*observed*: [Jobright](https://jobright.ai/tools/resume-job-matcher),
  [Kickresume](https://www.kickresume.com/en/ai-job-matcher/)). It costs ~1 frontend day and $0 to run
  (CTO). The file never leaves the browser, so the route, limits, budget and privacy promise don't change.
- **Flow:**
  1. Under the CV box: "or choose a PDF". Tapping it opens the system file picker (PDF only).
  2. While the file is read: "Reading <file name>…" in the box's place; the Match button waits.
  3. The extracted text fills the CV box, with a line: "Text from <file name>. Check it: two-column
     CVs can come out in the wrong order. Your file stays on this device." The visitor can edit it.
  4. They press Match as today. The server gets text only.
  5. Choosing another file replaces the box's text, after asking inline (never a browser dialog) if
     they edited it. "Edited" means the box's text differs from what the last PDF filled in.
  6. The form's lead and hint change with it: today's "No file upload." goes, and the lead names both
     ways in (exact words: `design/10-match/handoff.md`, section 11.6).
- **Acceptance criteria** (deployed app, 360 and 1280 px, light and dark; an iPhone or Android phone
  once; synthetic PDFs made from `fixtures/cv/`, never a real CV):
  - [ ] A one-column PDF fills the box with its text, in order, within 3 s, and Match then works.
  - [ ] A two-column PDF fills the box; the note about order is shown; the visitor can fix it by hand.
  - [ ] The browser's network log shows no request carrying the file; the match request carries text.
  - [ ] The PDF reader is not downloaded until a file is picked (home and `/match` load no larger
        than before).
  - [ ] A scanned PDF (no text layer) shows "No text found in this PDF. Paste the text instead.", and
        the box is unchanged.
  - [ ] A .docx, an image or a PDF over 10 MB is refused before reading, saying which.
  - [ ] A PDF whose text is over 15,000 characters fills the box and shows today's over-the-limit
        error with the count; nothing is cut silently.
  - [ ] A password-protected PDF gets "This PDF is locked with a password. Paste the text instead."
  - [ ] A broken PDF gets "This PDF could not be read. Paste the text instead."
  - [ ] With the network cut before the first pick, the reader fails to load and says: "The PDF reader
        did not load. Check your connection and choose the file again, or paste the text."
  - [ ] A scan whose only text is a page number counts as "no text found", not as filled.
  - [ ] On a phone 360 × 640 px, the "Choose a PDF" control is visible or one short scroll away, and
        the hint says it exists before the visitor scrolls.
  - [ ] The picker is reachable by keyboard and named for a screen reader; the status lines are read.
  - [ ] `/about` and the privacy note say the file is read on this device and never sent.
- **States:** choosing (picker open); reader failed to load; reading; text filled (with the order note); no text found; locked
  with a password; not a PDF; too large; could not be read; over 15,000 characters (today's error).
- **After launch we'll know it worked when:** the share of match starts on phones goes up (not
  measurable without tracking; we accept checking it by hand on two phones at acceptance instead).

