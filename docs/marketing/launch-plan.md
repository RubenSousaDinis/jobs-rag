# Launch plan

Written by the CMO on 2026-12-21. Launch: **Friday 2027-01-15**. Goal for 01-15 → 01-24: **300
searchers** (sum of daily distinct search keys, `growth.md`). Behind it: a live product Rúben can
point to when he applies from 01-26. Rúben publishes everything; this file makes each post a
copy-paste. Positioning: `positioning.md` (the step before career-ops, reasons you can check).

## The constraint that shapes the launch

The app is sized for a quiet launch, not a front page (*measured*, `src/lib/limits/rules.ts`,
`src/lib/llm/budget-rules.ts`):

| Action | Per person | Everyone, per UTC day |
|---|---|---|
| CV match (Opus, ~$0.07 each) | 3 | **30** |
| Reading a sentence into filters (Haiku) | 30 an hour | 1,500 |
| Search | 120 an hour | 20,000 |
| LLM money, all kinds | — | $2 (and $40 a month) |

So:
1. **Lead every post with search, not the CV match.** Search is what 300 people can actually use.
   The match is shown through the public example match (#70), which costs nothing per visit. Say
   plainly in the post that live matches are capped at 30 a day because it runs on a hobby budget
   (*judgment*: being honest about it reads better than a "limit reached" surprise).
2. **Don't stack channels on one day.** Spread them over 01-15 → 01-22 so each day's caps serve
   that day's visitors, and each channel's effect shows up in the daily counts separately.
3. **Open question for the CTO/CPO (not blocking the plan):** what a visitor sees when the day's
   1,500 sentence reads or $2 are gone. If search still runs on plain words, we're fine; if it
   errors, that's a launch bug. Filed as an issue if the answer is "errors".

## Channels, in order

Expected numbers are *judgment* with no data behind them yet; the first real one replaces each.
"Rules" come from `docs/research/2026-12-21-launch-community-rules.md`.

| Day | Channel | Why this audience | Anchor | Expected searchers | Rules (*observed* unless marked) |
|---|---|---|---|---|---|
| Before | 5–10 testers (`first-users.md`) | Catch what breaks; get one quote in their words for the posts | Private link | 5–10 | n/a |
| Thu 01-14 | Blog post live (PR #197), repo public | The anchor every other post links to | rubensousadinis.github.io | 0 on its own | n/a |
| Fri 01-15 | LinkedIn (Rúben's profile) | His network includes the people he'll apply to: the real goal | Product link + one screenshot of a cited reason | 30–80 | n/a |
| Fri 01-15 | Portuguese dev community (r/devpt or similar) | Home crowd, EU job seekers | Product link | 20–50 | **Unknown**: Reddit blocked our reader. Rúben reads the sidebar logged in |
| Sun 01-17, ~07:00 UTC | Show HN | Biggest technical audience; it rewards the eval and lessons | Product link (not the blog: blog posts aren't Show HN) | 0–500+ | Allowed as "Show HN: …"; must be usable with no signup (true); removed for "quickly-generated one-offs", so the text leads with the depth: corpus size, public eval with what lost, 12 lessons. Never ask anyone to upvote ([showhn](https://news.ycombinator.com/showhn.html)) |
| Wed 01-20 | r/cscareerquestionsEU | EU job seekers: the core user | Product link | 20–100 | **Unknown**, same as above. May be weekly-thread only |
| Thu 01-21 | dev.to: lesson 01 as a full article | RAG learners; repo stars | Repo + lesson | stars, not searchers | Allowed only as a teaching article; link-only or promo posts break the terms |
| Thu 01-21 | r/Rag, r/learnmachinelearning | RAG learners | Repo | stars | **Unknown**; search hints (unverified) at a weekly showcase thread |
| Optional | Product Hunt | Weak fit: free tool, 30 matches a day | — | — | Self-launch allowed with a personal account; day starts 08:01 Lisbon; never ask for upvotes |

**Dropped:** Lobsters (invite only; new accounts can't post their own work for 70 days, and careers
are off-topic). r/LocalLLaMA (the app runs on hosted models, not local; off-topic, *judgment*).

**Why Show HN on Sunday 01-17, not launch day.** Claim: a Sunday-morning UTC post is more likely to
get traction, and it keeps the launch-day risks apart from the traffic spike. Evidence: the only
dataset study we could check (all HN stories, 2018–19, SQL shown) found Sunday 06:00 UTC ~2.5× more
likely to reach 50 points than Wednesday 09:00 UTC (*observed*, old and not Show HN-specific, see the
research note); spreading the load (*judgment*). Confidence: low. Changes my mind: a newer Show
HN-specific dataset. Cost if wrong: one weaker HN slot. A second Show HN isn't allowed for the same
thing, so we get one shot.

**Reddit, before any post:** Rúben opens each subreddit's rules logged in (5 minutes) and notes
them here. Product Hunt's own guide warns against dropping a link in a community you've never posted
in; that applies to every subreddit where he has no history.

## What each post needs

| Need | Owner | Status |
|---|---|---|
| Repo public, README runs with no paid keys | Rúben, CTO (#199) | open |
| Domain, or decide to launch on the Vercel URL | Rúben | open (name undecided, spec §16) |
| One screenshot: a reason with its ad sentence marked | CMO, from the live app | after testers |
| One line from a tester, in their words, with permission | Testers via Rúben | none yet |
| `/eval` numbers with their caveat (#192 grades) | CPO | 256-dim floor live; grades open |
| Drafts per channel in `drafts/` | CMO | next |

## How we'll know (per channel)

The page-load count by referrer host (#148) is the only way to tell channels apart. **If #148
isn't live by 01-08, every channel's result is a guess.** Searchers come from the rate-limit
counters, by day. Stars from GitHub insights. Each channel row gets its real number here the day
after.

## Kill rules

- A channel that brings fewer than 10 searchers the day after doesn't get a second post.
- If live search is down (search-alarm red), no post goes out that day (PRD 007 "States").
