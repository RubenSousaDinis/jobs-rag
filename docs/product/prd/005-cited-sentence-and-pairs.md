# PRD 005: The exact cited sentence, and CV/Job pairs

Status: **ready for build.** The CPO's decision on PR 10b's experiments A and B (2026-12-15,
`docs/company/decisions.md`). Design already exists: `design/10-match/handoff.md`, "the opened
passage, in its two forms" (`#match-sentences`) and "the upgrade: a reason with the CV fact apart"
(`#match-pairs`).

## The decision

- **A, one block per sentence: yes, before launch.** Today a citation opens the whole passage (median
  748 characters, *measured* in 10b), so the reader hunts for the part that supports the reason. With A
  the model cites one sentence (median 112–131 characters, *measured*, 3 runs, no citation dropped) and
  the page marks it inside its passage. A reason you can check at a glance is what we have that Jobright
  doesn't show (vision, *observed*). Cost: +$0.01 a match (*measured*), about +13%.
- **B, `CV:` / `Job:` labelled reasons: yes, with A.** 30 of 30 lines came back labelled (*measured*,
  3 runs). It lets a reader scan "you have / they want" instead of parsing a sentence. Lower value than
  A (*judgment*), and cheap because it touches the same prompt and parser.
- **Condition:** A and B were measured apart. The PR runs them together on the 5 synthetic CVs (about
  $0.45, the CTO's OK) and reports cited length, labelled share, sections parsed and cost per match. If
  the two together drop any citation or parse below 100% of sections, ship A alone and report why.
- **Confidence:** high for A, medium for B. What would change my mind: the combined run losing
  citations, or the pair reading worse than the paragraph on a phone.

- **User and job:** a job seeker reading a match wants to check each reason fast: what in my CV, what
  in the ad, and exactly where the ad says it.
- **Flow:**
  1. Each reason shows as a pair: **CV** (the CV fact) and **Job** (what the job asks or offers), with
     its citation number after the Job line.
  2. Opening the citation shows the whole passage with the cited sentence marked, and the caption
     "The model cited the marked part."
  3. A line the server could not split stays a paragraph, in the same list.
- **Acceptance criteria** (deployed app, 360 and 1280 px, light and dark, 3 synthetic CVs):
  - [ ] At least 90% of reasons show as CV/Job pairs; the rest as paragraphs, none broken.
  - [ ] Opening any citation shows its passage with a marked part shorter than the passage.
  - [ ] Spot-check 10 citations: the marked sentence supports the Job line.
  - [ ] The mark is visible in dark mode and the caption is read by a screen reader.
  - [ ] Cost per answered match on the PR's run is at most $0.11.
- **States:** cited sentence not found in its passage → the sentence alone, unmarked, never a guess;
  every block of a passage cited → the passage unmarked.
- **Out of scope:** citing the CV side (the CV is not a document the model cites); changing verdicts.
- **After launch we'll know it worked when:** spend per answered match stays ≤ $0.11 and the
  citation-support eval (PR 14, after 01-26) scores the sentence form at least as well as the passage
  form.
- **Issue:** #71
