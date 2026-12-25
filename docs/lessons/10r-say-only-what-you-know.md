> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 10r. A filter the visitor can see

> Code at tag [`lesson-10r`](../../../../tree/lesson-10r). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

[Lesson 10q](10q-jobs-you-could-take.md) made the CV match look only for jobs in the visitor's country.
The server knew which country, and where it got it. The visitor knew neither. They saw eight jobs and had
to guess why these eight.

A filter nobody can see looks like a bug when it is wrong. So when software decides something for a person,
the page owes them three things: what was decided, where it came from, and how to change it.

The hard part is the wording. A sentence on a page is a claim, and it can say more than the data behind
it. "Jobs open to people in Portugal" sounds right. What we know is that the ads *list* Portugal, or
somewhere that includes it. Some of those ads go on to ask for the right to work in France.

## What was built

- [`place-control.tsx`](../../../../blob/lesson-10r/src/components/match/place-control.tsx): three radio
  buttons (read it from my CV, a country, anywhere) and a country field you type in.
- [`place-words.ts`](../../../../blob/lesson-10r/src/lib/llm/match/place-words.ts): every sentence about the
  place, as functions of what the server returned.
- [`ad-places.ts`](../../../../blob/lesson-10r/src/lib/llm/match/ad-places.ts): the places an ad lists,
  moved out of the server's file so the browser can use the same code.
- [`match-view.ts`](../../../../blob/lesson-10r/src/lib/ui/match-view.ts): the places on a card, the
  visitor's country first, with a count of the rest.
- [`match-test-states.ts`](../../../../blob/lesson-10r/src/lib/ui/server/match-test-states.ts): 13 new
  synthetic outcomes, so every state can be opened in a browser without a model call.
- PR: 10r, issue #103

![The control at 360 px, with "po" typed and three countries listed](images/10r-control-360-light.webp)

## What was measured

Everything here ran on synthetic outcomes. No model was called, so this says nothing about how good the
matches are; lesson 10q has those numbers.

| What | Value | Measured / estimated | Command |
|---|---|---|---|
| 50 test states in the built app, 360 and 1280 px, light and dark: no sideways scroll, console error or new target under 44 px | 200 of 200 | Measured | `place.cjs` |
| Lowest text contrast in the new parts | 6.83 : 1 | Measured | `place.cjs` |
| Keyboard, mouse and touch checks of what the page sends | 42 of 42; the first version failed at least 11 | Measured | `place.cjs --drive-only` |
| Deliberate breaks caught by the tests | 18 of 18 | Measured | by hand: one edit, then `vitest` |

[`place.cjs`](../../../../blob/lesson-10r/design/10-match/built/place.cjs) needs the built app running and
Playwright installed globally; its first lines have the commands.

What lost:

| Variant | Why |
|---|---|
| A native `<select>` for the country | The search page has one. A phone's picker for ~250 names is a long scroll, with no typing |
| Importing the server's `place.ts` in the page | It imports the search filters, and those import `node:crypto` and the embedding client |
| A second, smaller "places" function for the page | The card and the model's reasons could then disagree about the same ad |
| "Anywhere" starting a new match at once | One click fewer, and one of the visitor's three matches a day gone without asking |

## Pitfalls

- **Green tests, wrong country.** Type "Portugal", press Enter, and the first version sent Afghanistan. A
  name typed in full swapped the filtered list for all 250 countries, while the first row stayed active.
  Our tests typed "port", read the name in the field and never typed a whole name. Now they check the
  request body for every way to pick.
- **A press is not a click.** Pressing "Anywhere" took the focus from the field, which closed the list, which
  moved "Anywhere" away before the button came up. No click happened. Test tools without a layout can't see
  this. The list now waits for the press to end.
- **The planned words were ahead of the data.** The product document says "No open job takes people in
  Portugal". We can't know who an employer takes. The page says no job *lists* Portugal or a wider area. The
  same check changed "The ad doesn't say which countries": we had read only its location field, and the text
  may well say. Now the sentence names the location.
- **Absence needs a source too.** The search server can include remote ads that name no country. An older
  server ignores that request without an error. The page mentions those ads only when the outcome confirms
  them, and otherwise says nothing.
- **"It didn't count" is the server's to say.** An empty result usually gives the match back, but not
  always. A page that worked it out from "no jobs" would sometimes promise a match that is gone.
- **A tag can lie on the page as well.** "Anywhere in France" is stored with a Worldwide tag. Printing the
  tags would call the job worldwide. Sharing the server's function brought its fix along.
- **Enter means two things.** In a form it submits; in a list it picks. Here a submit costs one of three
  matches, so Enter never submits from this control. Our first
  fix covered only the text field; the radio buttons still did.
- **Two controls can disagree.** A country filter set by hand wins over this control. Hiding the control
  would hide the reason too, so it stays, with a line that says the filter wins.

## Try it

Run the app with its test states and open a result:

```sh
pnpm build
SEARCH_UI_TEST_STATES=1 LLM_MODE=replay pnpm start
# http://localhost:3000/match?state=match-place-cv,avail-ok
```

Paste any text and match. Then open `match-place-unconfirmed` and find the sentence that is missing.

Now, in `ad-places.ts`, replace `tags.sort((a, b) => a.rank - b.rank)` with `tags`, and guess what the
first card will say before you rebuild. Which reader notices, and would you have noticed without the test?

```sh
pnpm exec vitest run src/components/match src/lib/ui/match-view.test.ts
```
