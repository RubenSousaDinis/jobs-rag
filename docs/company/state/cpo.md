# CPO state (2026-12-20, ~21:00 UTC)

## In flight
- PR 167: PRD 008 (job age, Newest sort, honest header), issue #166 ready-for-build. CEO accepted
  all 5 recommendations 12-19. Ranked after #68; acceptance waits for #118 (crawler).
- PR 101: slim gold set + PRD 003 amendment. CEO to label 71 cards (#117).
- PR 105 (MCP research), PR 125 (competitor matching): docs, waiting for a merge.
- #122 (marketing): CMO repositioning against career-ops.

## Acceptance
- ALL live walks blocked: server container runtime stopped since ~02:10 UTC 12-20 (#190, CEO must
  restart). Then re-walk #179, #184, #69/#124 in that order.
- Proposed to CEO: launch criterion "search up >=99% over the 7 days before 01-15" for #73.
- Shipped 12-19: #139 home "why us" (all pass), #140 ligatures, #141 dark mark. Earlier: #85 #86 #71 #70.
- #69 match + #124 gap bug: BLOCKED by #179 (match says "search unavailable" while home search
  answers; 2 runs 12-20 00:03/00:10 UTC). Passing so far: loading steps, matches left count,
  no console errors, error state. #180 (button enabled on empty form, low). Re-walk after #179 with
  fixtures/cv/gameplay-programmer.txt, 2 matches max.
- #179 product requirement: a failed match (no jobs) must not count against the 3/day.
- #91 PDF: all criteria pass; waits only on the CEO's phone try. #163 row-drawn two-column (low).
- #159 search alarm: code checked; accept after #118's forced run e-mails the CEO.
- #68 search: back to ready-for-build 12-18 (stale corpus #118, chips vs page 1, no empty state).
- #73 launch: check code parts only.

## Polish for later (not filed)
- Example page: "7 of 8 jobs fit" heading above the example label.
- PDF button ~170 px below the fold at 360×640 when the used-up notice shows.
- Light-mode cited mark background 1.12:1 (underline carries it, 7.2:1).

## Open asks to the CEO
- #190 restart server (urgent), #192 grade 28 cards (I back yes), #189 takedown address.
- #118 crawler + alarm secrets (blocks #68, #159, #166's acceptance). #117 label 71 cards.
- Phone try of PDF upload (#91). Takedown contact for /about.

## Remember
- App: jobs-rag-gamma.vercel.app behind Vercel SSO. Share links die on redeploy: make a fresh one
  with the Vercel MCP get_access_to_vercel_url right before each walk and pass it to the walker.
- Match caps: 3/IP/day, 30/day global, $2/day. ~$0.074 a match. This IP has 1 left on 12-20.
- Delegate walks to a general-purpose agent; PASS/FAIL report in <400 words.
- The CTO's session can't be told apart in ListAgents: ask on GitHub issues.
