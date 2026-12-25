> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 2d. "Anywhere in France" is not anywhere

> Code at tag [`lesson-2d`](../../../../tree/lesson-2d). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A rule that reads text can be wrong in two ways, and the two rarely cost the same. Here the rule gives
a job the tag `Worldwide`, and a job with that tag passes every location filter. Give the tag wrongly
and someone in Portugal sees a job they can't take: a small annoyance. Withhold it wrongly and
everyone who filters by country never sees a job they could take, and nobody finds out.

So the rule must not aim for the most right answers. It should remove the tag only when it is sure,
and keep it in every other case. The trick is where "sure" comes from. A list of words that cancel a
limit ("except", "outside", "hours", "preferably") is never finished. A list of what we *do* know is:
countries, US states, a few regions, and words that name no place. If one other word is left over, the
rule isn't sure, and the tag stays.

## What was built

- [`src/lib/normalise/location.ts`](../../../../blob/lesson-2d/src/lib/normalise/location.ts):
  `reallyAnywhere` holds the rule in words; `everyPlaceKnown` moved here from the match, which now
  imports it.
- [`src/lib/normalise/anywhere.test.ts`](../../../../blob/lesson-2d/src/lib/normalise/anywhere.test.ts):
  the cases, and 110 held-out strings.
- [`src/lib/ui/location-line.ts`](../../../../blob/lesson-2d/src/lib/ui/location-line.ts): reads cards
  with the old tags and with the new ones.
- PR: "2d: 'Anywhere in France' is not Worldwide", issue #117.

"US - Anywhere" and "US, Canada, Worldwide" hold the same kind of words, all of them known. Two things
tell them apart. "Worldwide" and "global" name the world by themselves, so a place beside them says
something else, such as where the office is. "Anywhere" takes its limit from its neighbour. And the
neighbour has to be joined to it ("in", a dash, brackets) and not listed next to it (a comma, "or",
"and", a slash).

## What was measured

All on a copy of the pilot (4,190 jobs, 571 different location texts), 2026-12-25.

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Before | Jobs tagged Worldwide that say "Anywhere in X" | 69 of 89 | measured | the SQL in lesson 10q |
| Chosen | Location texts whose tags changed | 6 of 571, all "Anywhere in X" | measured | old and new code over every text |
| Chosen | Tag gone after a real `--refetch` of the 6 boards | 62 of 85 jobs live that day | measured | `pnpm crawl --boards … --refetch --no-embed` |
| Chosen | Chunks that lost their vector because of it | 0 | measured | the same run |
| Chosen | Jobs found for Portugal in one company's search | 33 before, 11 after | measured | `pnpm search "account executive" --mode text --country PT` |
| Chosen, first pass | Held-out strings that match their label | 73 of 110 | measured | `pnpm vitest run src/lib/normalise/anywhere.test.ts` |
| Chosen, final | The same | 74 of 110 | measured | the same |
| Final | Held-out strings that wrongly lost a tag they had | 0 | measured | the same |

74 of 110 looks poor, and it is the number we want to be honest about. Of the 36 misses, 34 keep a tag
that a careful reader would remove: "Anywhere in the lower 48", "Worldwide role. US citizens only.",
"Global HQ (San Francisco, CA)". Each is a job shown to too many people, as before this change. The
other two are a label that was wrong ("anywhere in England") and a text that never had the tag
("Globally distributed").

We could have added a pattern for each. We didn't: the pilot has none of them, and every pattern is a
new way to hide a job. One wrong tag we know of stays in the pilot: "Anywhere in Québec" (2 jobs),
because the tables hold no Canadian provinces by name.

"The EEA", "the Nordics", "DACH" and "Benelux" also keep the tag. Teaching the tables those names would
change the tags of every job that uses them, not only of those that say "anywhere".

## Pitfalls

- **The first pass scored below what the design allowed.** "And" was on the list of words that name no place,
  so the code deleted it before the check that looks for it. "US and anywhere" lost its tag. The
  hand-written cases caught it, not the held-out ones.
- **A guard that no test needs may not be a guard.** Removing each line in turn showed two that changed
  nothing. Both went. A third had no test, and got one.
- **Fixing the tag by hand in SQL hides the row from the crawl.** We put the old tags back with an
  `update` to compare searches, then crawled again: nothing changed. The crawl compares a stored hash
  of the row, and an `update` doesn't touch the hash. Fixes must go through the crawl.
- **The page and the data don't change on the same day.** The app reads old tags until the crawl runs.
  With the new rule alone, a card would have read "Anywhere in France · also Worldwide".
- **A default can point at the wrong database.** Without `DATABASE_URL`, our scripts use the local
  pilot. One command nearly ran a migration on it. A wrapper that sets the address each time is safer
  than remembering to.

## Try it

Write ten location texts a recruiter might type, and decide for each whether the tag should stay
*before* you run anything. Add them to `anywhere-heldout.json` as `["text", true]`, then:

```sh
pnpm vitest run src/lib/normalise/anywhere.test.ts
```

Look at the kind of each miss, not the count. A `true` that lost its tag is a hidden job: that one is
worth a fix. For a `false` that kept it, ask first what a new pattern could hide.
