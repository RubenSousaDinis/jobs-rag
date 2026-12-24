> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 7i. One setting, many links

> Code at tag [`lesson-7i`](../../../../tree/lesson-7i). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A page often has a switch for something that isn't ready yet. Here it was one empty constant: the
address of the public repository. While it was empty, `/about` said "The repository is not open yet",
the footer had no "Source code" link, and the eval page showed file names and commits as plain text.

Filling it in looks like a one-line change. But the constant was a switch for links on every page, and
the code behind them had never run with a real address. Nobody had clicked them, because they weren't
there. Turning on a switch ships everything behind it, so the work is to list what it turns on and
check each thing.

Two kinds of link behaved differently:

- A link to a **file on the default branch** follows the project. It breaks only if the file moves, and a
  test can check that the file exists.
- A link to a **commit** points at one moment in history. If history is rewritten, or a branch is
  squashed when it merges, the saved commit id may not be in the public repository at all.

So files are links and commits are text.

## What was built

- [`src/lib/ui/site-facts.ts`](../../../../blob/lesson-7i/src/lib/ui/site-facts.ts): the repository's
  address. It can't be empty any more, and the slot for a takedown e-mail address is gone.
- [`src/components/outside-link.tsx`](../../../../blob/lesson-7i/src/components/outside-link.tsx): one
  component for links that leave the site. It opens a new tab, shows an arrow and says so to a screen
  reader.
- [`src/components/about-page.tsx`](../../../../blob/lesson-7i/src/components/about-page.tsx): an employer
  who wants their job board removed opens a GitHub issue. The page says the issue is public before the
  link, not after it.
- [`src/components/eval-page.tsx`](../../../../blob/lesson-7i/src/components/eval-page.tsx): commits are
  text, and a saved row that names two files gets two links.
- PR: 7i

![Sections 4 and 5 of the about page, and the footer, at 1280 px](images/7i-about-1280-light.png)

## What was measured

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen: files as links, commits as text | different GitHub addresses on `/`, `/about` and `/eval` | 8 | measured | `node links.mjs http://localhost:3000` (below), against `pnpm build && pnpm start` |
| Chosen | their answers, signed out | 7 answered 200; the new-issue form answered 302, to GitHub's login page | measured | same |
| Lost: commits as links | commits named in the saved rows that are on `main` | 0 of 9 | measured | the loop below |
| Lost: one link per saved file name | linked paths that are not a file in the repository | 1, `eval/gold-real.ts+eval/gold-real-labels.json` | measured | `pnpm vitest run src/app/eval`, with `path.split("+")` changed to `[path]` in `eval-page.tsx` |

The first script reads the HTML the server sends and asks for each address once, with no login:

```js
// links.mjs: node links.mjs http://localhost:3000
const base = process.argv[2];
const seen = new Map();
for (const page of ["/", "/about", "/eval"]) {
  const html = await (await fetch(base + page)).text();
  for (const [, href] of html.matchAll(/<a [^>]*href="(https:\/\/github\.com\/[^"]+)"/g))
    seen.set(href, new Set([...(seen.get(href) ?? []), page]));
  console.log(page, "/commit/ in the HTML:", html.includes("/commit/"));
}
for (const [href, pages] of seen) {
  const res = await fetch(href, { redirect: "manual" });
  console.log(res.status, href, [...pages].join(" "), res.headers.get("location") ?? "");
}
```

The second asks git whether each saved commit is part of `main`:

```sh
for c in $(grep -o '"commit": "[0-9a-f]*' eval/results.json | cut -d'"' -f4 | sort -u); do
  git merge-base --is-ancestor $c origin/main 2>/dev/null && echo "$c on main" || echo "$c not on main"
done
```

Mapping each old commit id to its new one was the other option. It lost because it would need a table
kept by hand, and the next row saved on a branch would break it again when that branch is squashed.

## Pitfalls

- **The second dead link was not in the issue.** The issue had found the commits. The new test, which
  checks that every linked file exists, then failed on a file nobody had listed: the real-ads series
  saves its two files as one string joined by `+`, and the page made one address of it. Check every
  link, not just the ones you suspect.
- **An existing test asked for the wrong thing.** One test said a commit is a link once the address is
  known. It passed with an invented address and an invented commit. It proved the code did what was
  written, not that the link led anywhere.
- **A redirect is not a success.** The new-issue form sends a signed-out visitor to a login page. That is
  how it should behave here, but the check can't see the form behind the login. Someone with an account
  has to open it once.
- **Say the cost before the click.** A takedown request on GitHub can be read by anyone. A warning under
  the link arrives after some people have already followed it, so a test holds the order.
- **`noreferrer` belongs with the new tab.** These links use the same `rel` as the job links in
  [lesson 7b](07b-links-that-open-a-new-tab.md), which kept outside links in the same tab. Once the app
  could be [installed](7h-installable-without-a-service-worker.md), that rule changed: an installed window
  may have no Back button.

## Try it

Point the page at a file that doesn't exist, and see which check notices.

```sh
sed -i.bak 's#"eval/score.ts", "how#"eval/scores.ts", "how#' src/components/eval-page.tsx
pnpm typecheck
pnpm vitest run src/app/eval
```

The type checker passes, because a path is only a string. The test fails and names the address. Now put
the file back, and think about the opposite case: what would you have to change for a commit link to be
safe to show, and who would have to keep it true?

```sh
mv src/components/eval-page.tsx.bak src/components/eval-page.tsx
```
