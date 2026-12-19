> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 7f. Newest first, without leaving the relevant set

> Code at tag [`lesson-7f`](../../../../tree/lesson-7f). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A search page that can sort by date has two ways to do it. It can ask the database for the newest
jobs that match the filters, or it can take the jobs the search already judged relevant and only
change their order. The first one looks more powerful, but it is a different search: a job posted
yesterday that only shares the word "engineer" with your query now beats the one you were after.
The second can only show jobs that were already relevant. PRD 008 asked for that second promise:
Newest shows *the same jobs* as Most relevant, newest first. So the sort is a view, applied in the
app after `search()`, and the ranking code never sees it.

Two smaller ideas come with it. A card says when its ad was posted, and past 90 days it says it in
words ("Posted 8 months ago"), set muted, because a date alone makes you do the arithmetic. And the
page says when the boards were last read ("Open jobs, checked today, 23:04 UTC"), which is not when
the ads were posted.

## What was built

- [`src/lib/ui/order.ts`](../../../../blob/lesson-7f/src/lib/ui/order.ts): `orderCards(cards, sort)`,
  a pure, stable sort by `publishedAt`, undated cards last.
- [`src/lib/ui/posted.ts`](../../../../blob/lesson-7f/src/lib/ui/posted.ts): `postedLabel(publishedAt, now)`,
  the 90-day rule.
- [`src/lib/ui/address.ts`](../../../../blob/lesson-7f/src/lib/ui/address.ts): `sort=newest` in the
  address. When it's missing, the page uses Most relevant, so every old link still works.
- [`src/components/sort-control.tsx`](../../../../blob/lesson-7f/src/components/sort-control.tsx): two
  links with `aria-current`. They work without JavaScript, and with it they replace the address
  inside a transition.
- [`src/app/search/page.tsx`](../../../../blob/lesson-7f/src/app/search/page.tsx): reads the crawl
  time from the home page's cached corpus read.
- PR: see the PR for branch `7f-newest-sort`.

## What was measured

All on the synthetic fixture corpus (199 jobs), in a throwaway database on the local Postgres, with
no API key set, so the search ran on words only.

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Newest, "data engineer" | job IDs shown vs Most relevant | same 20 IDs, different order | measured | `curl` both addresses, diff the sorted `job-…` IDs |
| Newest, "climate" | posted dates top to bottom | 14 Oct, 29 Sep, 4 months ago | measured | Playwright, `.card time` |
| Sort control at 360 px | hit area per option | 110×44 and 71×44 px | measured | Playwright `getBoundingClientRect` |
| Control while switching, first try | its top edge, idle vs pending | 474 px → 230 px (it jumped) | measured | Playwright, request held 1.5 s |
| Control while switching, kept | its top edge, idle vs pending | 474 px → 474 px | measured | same |
| Lost: ask the service for newest | — | not built | — | — |

The service variant was kept out on principle, not on numbers. It changes what is relevant, it
would touch `src/lib/rag/` while PR 5q changes ranking there, and the PRD's test ("the first 10
under Newest are all backend roles") would then depend on ranking again.

## Pitfalls

- **"Same search, new order" still moved the page.** The first build used the loading state a
  new search uses. That state also swaps the count line and its notices for the "Searching" stages,
  which are shorter, so the control jumped 244 px up while the list loaded. Changing the sort runs
  the same search again, so the header stays true: now only the list shows the loading state.
- **Two ranks on one card.** Under Newest, the card at position 2 can be the 3rd most relevant. The
  card's number follows the list, but the note under it explains a relevance score ("→ 3rd"). If
  that ordinal followed the list, the arithmetic would be wrong. The note keeps the relevance rank,
  and its screen reader label says "by relevance".
- **Rounding at the edges of a month.** `ageText` rounds days to months, so 1 April is "9 months
  ago" from 13 December, not 8. The first test fixture broke on exactly this.
- **Next 16's dev server writes `AGENTS.md`** into the working tree on start. Delete it before you
  commit.

## Try it

Sort a search by date, then check that no new job came in.

```sh
createdb -h localhost -p 55432 -U jobsrag jobsrag_try
DATABASE_URL=postgres://jobsrag:jobsrag@localhost:55432/jobsrag_try pnpm dev:setup
DATABASE_URL=postgres://jobsrag:jobsrag@localhost:55432/jobsrag_try IP_HASH_SECRET=$(openssl rand -hex 32) pnpm dev
# open /search?q=kubernetes, then press Newest
```

Write down the first five job titles under each sort. Every title should appear under both. Then
open `orderCards` and make it drop undated cards. The unit test fails, and a card disappears from
the page. That missing card is what the PRD's "same jobs" rule protects you from.
