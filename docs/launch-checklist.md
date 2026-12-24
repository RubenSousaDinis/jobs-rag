# Launch checklist

Target: **2027-01-15**. Issue #73, PRD 007 (`docs/product/prd/007-public-launch.md`), plan PR 13
(`docs/plan.md`, "PR 13 — Launch").

This merges plan PR 13's checklist, PRD 007's acceptance criteria and the launch items carried in
`docs/plan.md`. Each line says who does it and how it is checked. Nothing is ticked here until it is
done; a ticked line gets its proof (a link, a screenshot or a command's output) next to it.

**Who:** Rúben (CEO) owns anything public, accounts and money. The CTO owns code, history and
production checks. The CPO walks the product (public URL, a device not logged into Vercel, 360 and
1280 px, light and dark).

**Rule (PRD 007, "States"):** if the search service or the crawler is down on launch day, the launch
waits.

## 1. Before the switch (weeks before)

| | Item | Who | How it is checked |
|---|---|---|---|
| [ ] | The note to Ashby is settled (decision 1): if "tell first", it was sent at least 5 days before launch with no objection | Rúben | The sent date, and any reply, recorded in `docs/company/decisions.md` |
| [ ] | The takedown route is shown on `/about`: a public GitHub issue, no e-mail address (decision 2026-12-24) | CTO | On the deployed app, section 4 of `/about` says the issue is public and needs an account, then links to the repository's new-issue form, and the link opens it |
| [ ] | Budget and rate limits verified in production with a throwaway key at a $0.10 daily limit | CTO (Rúben makes the key) | The match refuses once the $0.10 is spent; the ledger row and the page's message in the PR or log |
| [ ] | Three consecutive green crawls | CTO | Three green runs of the crawl alarm in a row, linked |
| [ ] | Results pages `noindex`; home, `/eval`, `/about` indexable once `SITE_INDEXABLE=1` | CTO | `site-frame.test.tsx` ("robots per route") in CI; on the deployed app, the curl loop in `deploy/README.md` section 7 |
| [ ] | The footer disclaimer and the `/about` link on every page | CTO | `site-frame.test.tsx` ("the footer on every page") in CI; the CPO's walk below |
| [ ] | No real ad text in any commit | CTO | `git log -p --all` searched for three marker phrases taken from real ads in `fixtures/real/`: no match |
| [ ] | No real CV in any commit | CTO | Every CV fixture is synthetic (spec §20); `git log --all --stat` checked for CV-like files outside `fixtures/` |
| [ ] | No secret in history | CTO | A secret scanner run over the whole history (for example `gitleaks detect` on a fresh clone): zero findings, output linked |
| [ ] | Fresh clone on a clean machine: the README's no-keys commands run | CTO | The commands' output from a clean clone, no paid key set (spec §20.3) |
| [ ] | `pnpm eval --corpus fixture` reproduces the committed row | CTO | Its output against the row in `eval/results.json` |
| [ ] | Licence texts of the fonts embedded in the design mocks are present, or the fonts removed | CTO | A file listing each font and its licence, or a diff removing them |
| [ ] | The links in `design/*-research.md` verified or removed (they were written from memory) | CPO | Each link opened; dead or wrong ones removed in a PR |
| [ ] | Lessons 01–07 edited; 08–12 present and marked "Draft" | Rúben (edit), CTO (presence) | `docs/lessons/`: 01–07 without the Draft line, 08–12 with it |
| [ ] | Every tag the lessons and the README link to is pushed, and every link works | CTO | `pnpm lessons:tags --push` (spec §20.1), then `pnpm lessons:check --strict` prints `ok`. 03 isn't written; 07 and 12 are incomplete. None of them has a tag, or a link to one |
| [ ] | PRDs 001–006 each `shipped` on the deployed app | CPO | Their issues closed with the `shipped` label |

## 2. Launch day

| | Item | Who | How it is checked |
|---|---|---|---|
| [ ] | Search service and crawler up (else the launch waits) | CTO | The service's health check and the last crawl's alarm run, both green that morning |
| [ ] | Domain live | Rúben | The public URL loads over HTTPS |
| [ ] | Vercel protection off | Rúben | The public URL loads on a device not logged into Vercel |
| [ ] | `SITE_INDEXABLE=1` set for Production, then redeployed | Rúben | `deploy/README.md` section 7: the curl loop shows `index, follow` on `/`, `/about`, `/eval` and `noindex, nofollow` on `/search?q=test`, `/match` |
| [ ] | Home, a search, `/match`, the example match, `/eval`, `/about` all load with no login | CPO | The walk: public URL, a device not logged into Vercel, 360 and 1280 px, light and dark; one screenshot per page |
| [ ] | The 4 example queries and one CV match checked by hand on a phone | CPO | Screenshots from the phone |
| [ ] | Every page's footer has the disclaimer and the `/about` link | CPO | Seen on every page of the walk |
| [ ] | Firefox and Safari, once each | CPO | The walk's pages opened once in each; screenshots |
| [ ] | A screen reader announces the status lines (PR 7's carried check) | CPO | VoiceOver on a search and a match; what it said, noted |
| [ ] | A larger default font size doesn't break the layout (PR 7's carried check) | CPO | Browser default font at 200 %; screenshots at 360 px |
| [ ] | Typing with a real input method on a phone works (PR 7's carried check) | CPO | A query typed with the phone's keyboard (autocorrect and predictive text on); screenshot |
| [ ] | The repository is public, and contains no real ad text or real CV | Rúben (switch), CTO (the history checks above) | The repository opens logged out |

## 3. After

| | Item | Who | How it is checked |
|---|---|---|---|
| [ ] | The vision's number (300 searchers in 10 days) and its guardrails reported | CPO | The CPO's report on 2027-01-26 |

Out of scope here, as PRD 007 says: any announcement or post (the CMO drafts, Rúben publishes).
