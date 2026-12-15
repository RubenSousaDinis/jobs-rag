> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 13a. Going public without being indexed early: a robots switch

> A short companion to the launch (plan PR 13). Untagged: lesson 13 in the README's path is the
> citation eval (PR 14). The code is on `main` after PR 13a.

## The concept

A search engine decides whether to list a page from the page itself: a
`<meta name="robots" content="noindex, nofollow">` line in the HTML says "don't list this, don't follow
its links". A site under construction says it everywhere. On launch day it should say it only where a
listing would be wrong.

On a search app those are the results pages. `/search?q=…` is a visitor's query, not a page of ours:
indexed, it turns every query anyone ever linked into a thin page under our name. So the rule has two
parts with different lifetimes. Results pages are closed for ever, and say so themselves. The site's
own pages (home, `/eval`, `/about`) inherit a default that is closed until launch and open after. The
switch is an environment variable, so launch day is a setting and a redeploy, not a code change
merged under time pressure.

## What was built

- `src/lib/ui/site-indexing.ts`: `SITE_INDEXABLE`, read as on only for the exact value `1`;
  `siteRobots(env)` is the layout's default; `ROBOTS_CLOSED` is what results pages set.
- `src/app/layout.tsx`: `metadata` became `generateMetadata()`, so the variable is read when a page
  renders instead of once when the module loads.
- `src/app/search/page.tsx`, `src/app/match/page.tsx`: their own `robots: ROBOTS_CLOSED`. Next.js
  takes a page's `robots` over the layout's whole, so these win whatever the flag says.
- `src/app/site-frame.test.tsx`, "robots per route": seven addresses, flag off and on.
- `deploy/README.md`, section 7: the launch-day steps and a `curl` loop to check them.
- `docs/launch-checklist.md`: every launch item, who does it and how it is checked.

## What was measured

All on a local production build (`pnpm build && pnpm start`), no database or search service, with
`curl -s <url> | grep -o '<meta name="robots"[^>]*>'` **(measured)**:

| Page | Flag off (unset) | Flag on (`SITE_INDEXABLE=1`) |
|---|---|---|
| `/` | `noindex, nofollow` | `index, follow` |
| `/about` | `noindex, nofollow` | `index, follow` |
| `/eval` | `noindex, nofollow` | `index, follow` |
| `/search?q=test` | `noindex, nofollow` | `noindex, nofollow` |
| `/match` | `noindex, nofollow` | `noindex, nofollow` |
| an unknown address (404) | `noindex` (Next.js's own) | `noindex` (Next.js's own) |

And the pitfall below, measured: the build made with the flag on, then started **without** it, serves
`index, follow` on `/about` and `/eval` (prerendered) but `noindex, nofollow` on `/` (rendered per
request).

What lost:

- **Flipping the layout to indexable in this PR.** Simpler, one line. But the code would be merged
  weeks before launch, and any deployment between merge and launch day could be crawled.
- **A `robots.txt` that disallows `/search` and `/match`.** A disallowed page isn't fetched, so the
  crawler never sees its `noindex`, and a page that others link to can still be listed by its
  address alone. The meta line is the one that keeps a page out.
- **Accepting `true`, `yes` or `on`.** One exact value means a typo leaves the site closed, which is
  the safe way to be wrong before a launch.

## Pitfalls

- **Static pages read the variable at build time.** `/about` and `/eval` are prerendered, so they
  carry whatever `SITE_INDEXABLE` was when the build ran. Setting the variable in Vercel without a
  redeploy changes the dynamic pages only, and the site disagrees with itself. The launch steps say
  "redeploy" for this reason.
- **A const `metadata` in the layout would also be read at build** for static pages, but for dynamic
  ones at module load. `generateMetadata()` makes "when the page renders" the only rule.
- **A comment can fail a test.** `src/service/image.test.ts` greps `src/lib/` for imports of
  packages the self-hosted image deletes. The first draft imported Next.js's `Metadata` type, and then
  a comment explaining why it didn't quoted the import itself: the grep can't tell a comment from
  code. The module now declares the small type it needs.

## Try it

Ten minutes, no keys.

```sh
SITE_INDEXABLE=1 pnpm build && pnpm start -p 3713 &
for p in / /about /eval '/search?q=test' /match; do
  printf '%-16s ' "$p"; curl -s "http://localhost:3713$p" | grep -o '<meta name="robots"[^>]*>'
done
```

Then stop the server and start it again **without** the variable, but without rebuilding. Which pages
change and which don't? That split is the static/dynamic line of the build table `pnpm build` prints.
