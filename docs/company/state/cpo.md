# CPO state (2026-12-18, late)

## In flight
- PR 101: slim gold set + PRD 003 amendment. CEO to label 71 cards (#117).
- PR 105 (MCP research), PR 125 (how competitors match): docs, waiting for a merge.
- #139 home page "why us": ready-for-build, direction A (CEO pick 12-18), handoff in PR 137.
  Copy placeholders wait on the CMO (#122).
- #122 (marketing): CMO to reposition against career-ops. Our edge = quotes *checked* against the
  stored ad + search by meaning over every Ashby board + public eval.

## Acceptance
- Shipped 12-18: #85, #86, #71, #70 (daily real example, all checks passed 22:35 UTC).
- #68 search back to ready-for-build 12-18: corpus 82 h old (blocked by #118), page 1 not consistent
  with chips (Poland, AI Trainer), nonsense query returns junk with no empty state.
- #69 match + #124 gap bug: NOT walked; IP had used 3/3 matches. Walk after 00:00 UTC with the
  gameplay-programmer synthetic CV (2 matches max, ~$0.20).
- #91 PDF: 7 criteria pass; held for bug #140 (fi/fl ligatures split), a true two-column PDF check,
  and the CEO's phone try.
- Bugs filed 12-18: #140 ligatures (medium, pre-launch), #141 dark-mode mark invisible (medium).
- #73 launch: check code parts only.

## Polish for later (not filed)
- Example page: "7 of 8 jobs fit" heading sits above the example label.
- Posted ages ("8 months ago", top Ruby "over a year ago") next to "today's open jobs": freshness
  of postings, not of the crawl. Candidate unasked proposal: show/sort by freshness.
- PDF button ~170 px below the fold at 360×640 when the used-up notice shows.

## Open asks to the CEO
- #117 label 71 cards (~20 min). #118 crawler on server + secret (blocks #68's freshness).
- Takedown contact for /about (public, his call). Phone try of PDF upload (#91).

## Remember
- Deployed app: jobs-rag-gamma.vercel.app, behind Vercel SSO; share link via the Vercel MCP tool
  (get_access_to_vercel_url). Playwright with the cached headless shell 1259.
- Match caps: 3/IP/day, 30/day global, $2/day. ~$0.074 a match.
- Delegate walks to a general-purpose agent; they report criteria PASS/FAIL in <300 words.
- The CTO's session can't be told apart in ListAgents: ask on GitHub issues.
