> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5n. When a correct filter looks wrong

> Code at tag [`lesson-5n`](../../../../tree/lesson-5n). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A filter can be right and still look broken. The search for "remote backend engineer in Germany over
€100k" put a card reading "Poland" on page 1, under a Germany chip. Nothing in the filter was wrong:
the ad's primary location was Poland, and its secondary locations, which a job board API returns as
a separate list, included Germany. The filter read every location. The card printed one.

So before fixing a "wrong result", find out which layer is wrong:

1. **The raw data**: what did the source actually say?
2. **The normaliser**: did it turn that into the right tags?
3. **The filter**: did it compare the tags the way the spec says?
4. **The display**: does what the person sees explain why the job is there?

If you skip straight to layer 2 or 3, you'll "fix" a filter that was correct and hide a job someone
in Germany could have applied to.

## What was built

The acceptance walk reported three suspect results. Each one was traced through the four layers.

| Result | Raw field (job board API) | Tags | Filter | Cause |
|---|---|---|---|---|
| Backend role shown as "Poland" | `location: "Poland"`, `secondaryLocations: [Portugal, Ireland, Germany]` | country DE among others | passes on DE, as designed | The card shows only the primary location |
| Two "AI Trainer" coding roles | title "Full-Stack Developer …" / "Software Engineering AI Trainer …", department "Software Engineering" | function `engineering` from the title | the function filter is a hard SQL filter, and they pass it | No bug. "Backend" isn't a filter, so ranking is what puts them high. Whether this kind of gig work counts as Engineering is a product question |
| (found on the way) "United States" | `location: "United States"`, `secondaryLocations: [European Union, United Kingdom]` | region EU | passes on EU, which contains DE | Same as the first |

Two changes followed, both on the display side:

- `src/lib/ui/location-line.ts` builds the card's location line. When the location text doesn't
  already show why the job passed the location filter, it adds the tags that did: "Poland · also
  Germany", "United States · also EU". To decide whether the text already shows it, it reads the
  text with the same normaliser the crawl uses and runs the same overlap test the SQL runs
  (`passesLocation`). The card can't disagree with the filter, because both use one rule.
- The note's function row used to say "from the department" whenever a department existed. The
  title decides first, though, so for most jobs that was false. It now says "read from the title"
  when the title alone gives the stored function.

## What was measured

Nothing ranked or retrieved changed, so the eval wasn't run. The evidence is the trace through the
four layers: one deployed search, saved to a file and searched with grep, and three job board API
requests. The fix is checked by unit tests on synthetic inputs shaped like the real fields, plus a
render test that fails without the fix ("QuarrylanePoland Remote" with no "also Germany").

What lost: changing the filter so that only the primary location counts. That would make the card
and the filter agree by hiding jobs that are really open to Germany.

## Pitfalls

- **Grepping a 300 KB page.** The results page is an HTML document with a React payload in it, so
  every string appears twice, once escaped. Unescape the quotes before you search it.
- **The source changes under you.** One ad's title had changed by the time the API was read. Compare
  on fields that are stable (department, location), and say so when a title differs.
- **Copy from a design handoff can be wrong.** The handoff specified "from the department". A spec
  for wording isn't a spec for the truth.

## Try it

Find a job in the fixture corpus whose primary location is outside the EU and which has an EU
secondary location. Search with a country filter for one EU member and check its card. Then filter
on a region instead (`reg:Europe`) and predict what the line will say before you look.
