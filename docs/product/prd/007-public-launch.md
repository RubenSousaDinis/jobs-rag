# PRD 007: Public launch

Status: **ready for build** for the code parts (plan PR 13): `noindex` on results, the footer
disclaimer, the launch checklist. The rest is Rúben's: the domain, turning protection off, making the
repository public, the note to Ashby about a week before (decision 1), the takedown contact.
Target: **2027-01-15**.

- **User and job:** anyone with the link, on any device, can use search and match without asking for
  access, and an employer or Ashby can see what the site is and isn't.
- **Flow:** the visitor opens the public URL; every page works with no login; every page's footer says
  it's not affiliated with Ashby and links `/about`.
- **Acceptance criteria** (public URL, a device not logged into Vercel, 360 and 1280 px, light and
  dark, plus Firefox and Safari once each):
  - [ ] Home, a search, `/match`, the example match, `/eval`, `/about` all load with no login.
  - [ ] Results pages carry `noindex`; home, `/eval` and `/about` don't.
  - [ ] Every page's footer has the disclaimer and the `/about` link.
  - [ ] The repository is public, its README runs a fresh clone with no paid keys (spec §20.3), and it
        contains no real ad text or real CV.
  - [ ] PRDs 001–006 are each `shipped` on the deployed app.
  - [ ] PR 7's carried checks pass: a screen reader announces the status lines, a larger default font
        size doesn't break the layout, typing with a real input method on a phone works.
- **States:** search service or crawler down on launch day → the launch waits; budget used up →
  handled by PRD 002 and 006.
- **Out of scope:** any announcement or post (the CMO drafts, Rúben publishes).
- **After launch we'll know it worked when:** the vision's number (300 searchers in 10 days) and its
  guardrails, reported by the CPO on 01-26.
- **Issue:** #73
