> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 08. Looking at retrieval before an LLM hides it: the search page and its panel

> Code at tag [`lesson-08`](../../../../tree/lesson-08). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Once an LLM writes the answer, the retrieval under it disappears. A visitor sees a fluent paragraph
and cannot tell whether the search found the right passages or the model papered over a bad
search. So this project ships the search page first, with no model at all, and makes the retrieval
itself the thing on screen. Every result carries a note that says why it ranked where it did: its
passage's rank by meaning, its rank by words, and the reciprocal rank fusion sum that adds up to its
score. A panel shows the words the search kept and dropped, the filters it ran with, and where the
time went. The one idea: if the numbers the search already computed are shown as they are, the page
explains itself, and nobody has to trust a summary.

## What was built

- [`src/components/search-screen.tsx`](../../../../blob/lesson-08/src/components/search-screen.tsx):
  the results page, rendered on the server from one search outcome: every state of the handoff.
- [`src/lib/ui/note.ts`](../../../../blob/lesson-08/src/lib/ui/note.ts): the note on a card, built
  from the best passage's two ranks, so `1/(60+a) + 1/(60+b)` really equals the card's score.
- [`src/lib/ui/copy.ts`](../../../../blob/lesson-08/src/lib/ui/copy.ts): every sentence of every
  state as a function of the result, held to the handoff by tests.
- [`src/lib/ui/address.ts`](../../../../blob/lesson-08/src/lib/ui/address.ts): the address is the
  only place the search's state lives, so a link, Back, or a page loaded without JavaScript all run
  the same search.
- [`src/lib/ui/excerpt.ts`](../../../../blob/lesson-08/src/lib/ui/excerpt.ts): the quoted passage and
  its underlined words, by rule in the page's code, because the search returns no match positions.
- [`src/lib/ui/server/search-limit.ts`](../../../../blob/lesson-08/src/lib/ui/server/search-limit.ts):
  the limiter is asked before the search by meaning; whatever it says, the search still runs.
- PR: #36

## What was measured

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Excerpt rule as handed off (first line with a match, cut at 280) | cards of the 50 bench queries whose quote shows no underlined word | 105 of 975 (42 because the match sat past the cut) | measured, pilot database, read-only | a scratch script over `search()` in text mode |
| Chosen: start at the matched word's sentence when the cut would lose it | same | 63 of 975 | measured | same |
| All 33,625 pilot passages | cut at 280 at a sentence end / at a space / hard | 8,327 / 390 / 4 | measured | same |
| Quote = best passage, whatever it is | cards of the 50 bench queries whose best passage is the facts passage this site wrote | 89 of 975 (69 with another matched ad passage, 20 without) | measured in review, pilot database, read-only | a scratch script over `search()` in text mode |
| Chosen: never quote the facts; next ad passage, else a plain line | cards quoting this site's own sentence as the ad | 0 (69 quote the ad's next passage, 20 show the line) | follows from the rule; tested on hand-built cards | `pnpm test src/lib/ui/job-facts.test.ts` |
| Built page vs mock | first job title y at 360 px and 1280 px | 304 px and 268 px (mock: 304, 268) | measured | `design/07-search/built/screenshot.cjs` |
| Built page | JavaScript per route on first load | about 145 KB gzipped for `/` and `/search` | measured | same |

The remaining 63 quotes without an underline come from the underline rule itself (a word is
underlined only when it starts with the search's stem) and from matches only in the title or the
section heading. Both are honest: the note's ranks still say why the card is there.

## Pitfalls

- **A Suspense fallback breaks pages without JavaScript.** Streamed content needs script to swap in,
  so a no-JavaScript visitor would wait on the skeleton forever. The loading state became a pending
  transition on the client instead, and the server sends the whole page in the first response.
- **The limiter fails closed, the search must not.** The rate limiter refuses when it can't count.
  For the search that refusal costs only the embedding: the page asks for words only and says so.
  A database that is down also has to cost a moment, not postgres.js's 30-second connect wait, so
  the check has its own 1.5 s limit.
- **The note's numbers have to add up.** The job's best vector rank and best text rank can come from
  two different passages. Printing those would show a sum that is not the score. The note uses the
  best passage's two ranks, and a test checks the sum against `card.score`.
- **The page quoted itself.** Each job has one passage the chunker writes from its fields ("X is a job
  at Y. The location is …"), so a search for a title or a city can match it best. The first build
  put that sentence in the serif quote, signed "From the ad, under “Facts”". The ad never said it.
  The review caught it on the screenshots; the fix recognises the facts by section *and* by its
  opening sentence, because an ad can have its own "Facts" heading.
- **A search from the home page looked dead.** The navigation to `/search` waits on the server, and
  nothing on the home page said so. The box and the examples now share a pending transition that
  shows the status line and marks `main` busy.
- **Encoding a filter value by hand.** The address writes `;`, `,` and `:` unencoded, because they are
  legal and readable. Next decodes the whole value before the page reads it, so a value can never
  hold a `;` or `,`; the round-trip test had to say that instead of pretending otherwise.
- **jsdom's newest version needs a newer Node 22 than the repo's floor.** Version 26 was pinned.

## Try it

Run the page on the fixture corpus with the test-states flag, and break search by meaning on purpose.

```sh
SEARCH_UI_TEST_STATES=1 DATABASE_URL=postgres://…/<a test database> IP_HASH_SECRET=$(openssl rand -hex 32) pnpm build && pnpm start
# then open /search?q=senior+software+engineer&f=wp:hybrid;reg:EU;sen:senior&state=meaning-not_configured
```

Open "How this search ran". “senior” and “engineer” are in over 10% of passages, so the word search
drops them, and with search by meaning off almost nothing is left. Inside four filtered jobs the
search tries again with them: the word table reads "second pass". Now remove `state=…` and compare
the ranks in each note.
