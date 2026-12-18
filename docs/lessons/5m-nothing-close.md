> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5m. Saying "nothing is close"

> Code at tag [`lesson-5m`](../../../../tree/lesson-5m). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Vector search always answers. Ask for "zxqv flurb glorp wibblequat" and it still returns the 200
nearest passages, because "nearest" exists even when nothing is near. Fused with an empty word
search, those passages become 20 confident-looking cards, and a visitor can't tell junk from a
match.

Two signals tell the cases apart. The word search knows whether any query word occurs in the corpus
at all. The vector search knows how near its nearest passage is: the cosine similarity, from −1 to 1,
where unrelated text from the same embedding model still scores well above 0. Neither is enough
alone: a misspelt query ("pyhton develper") has no word in the corpus either, and an off-topic query
made of real words ("weather tomorrow lisbon") can be fairly near some ad. Flag only when both say
"far", and keep the results on screen anyway, so a wrong flag costs a sentence, not the jobs.

## What was built

- [`src/lib/rag/search.ts`](../../../../blob/lesson-5m/src/lib/rag/search.ts): `NOTHING_CLOSE_SIMILARITY`,
  `closenessOf`, and the vector side now returns each passage's similarity.
- [`src/lib/rag/search-schema.ts`](../../../../blob/lesson-5m/src/lib/rag/search-schema.ts): the
  optional `closeness` field, so an old service and a new app (or the reverse) still agree.
- [`src/components/search-screen.tsx`](../../../../blob/lesson-5m/src/components/search-screen.tsx):
  the notice above the list, the list labelled "closest", the count line "20 closest jobs".
- [`scripts/search-bench-closeness.ts`](../../../../blob/lesson-5m/scripts/search-bench-closeness.ts):
  `pnpm search:bench --closeness`, the measurement below.
- PR: 5m, issue #68.

![The nonsense query on the fixture corpus: the notice above the list, "20 closest jobs"](images/5m-nothing-close-1280-light.png)

The rule, in full:

```ts
const textMatched = x.textHits > 0 || x.words.some((t) => (t.chunks ?? 0) > 0);
const nothingClose = x.words.length > 0 && !textMatched && x.bestSimilarity !== null && x.bestSimilarity < NOTHING_CLOSE_SIMILARITY;
```

"A word in the corpus" reads the word statistics (`term_stats`), not only the word search's hits.
The word search skips very common words and respects the filters; "bakend enginer" got 0 word hits
because "enginer" stems to "engin", too common to search, yet that word is plainly in the corpus.

## What was measured

`pnpm search:bench --closeness` on the fixture corpus: 199 synthetic jobs, 1,561 passages, embedded
with voyage-4 (requested at 512 dimensions, stored at 256). Measured, 2026-12-18, one hybrid search
per query.

| Kind | Queries | Best similarity | A word in the corpus | Flagged at 0.35 |
|---|---|---|---|---|
| Real | 10 | 0.577 to 0.753 | all | none |
| Misspelt | 6 | 0.420 to 0.581 | 3 of 6 | none |
| Junk, no word in the corpus | 5 | 0.239 to 0.312 | none | all 5 |
| Junk, real words (lorem ipsum, cake recipe, weather, pizza) | 4 | 0.280 to 0.469 | all | none |
| Emoji only | 1 | 0.419 | no words at all | no |

The constant sits in the gap between the lowest misspelt query with no corpus word (0.420, "pyhton
develper") and the highest junk (0.312, "ffffffff"). It was put nearer the junk, at 0.35.

What lost:

- **Similarity alone.** "weather tomorrow lisbon" (0.469) scored above three of the misspelt queries.
  No threshold on similarity separates them; the word signal is what does.
- **The word search's hit count as the word signal.** "bakend enginer" had 0 hits but a corpus word.
  On the real corpus the same happens to every query whose only real words are common, or hidden
  by a filter: they would be judged on similarity alone.
- **Off-topic queries made of real words are not flagged.** "chocolate cake recipe" scored 0.280,
  under the constant, but one of its words is in the synthetic ads (6 word hits), so it shows unflagged. Accepted: the rule
  prefers a missed warning to a wrong one.

## Pitfalls

- **A small corpus understates similarity.** The more passages, the nearer the nearest one, for junk
  too. Production holds ~57k jobs, roughly 70 times the fixture, so its junk will score higher than
  0.312 and some will pass 0.35 unflagged. That is the safe direction; re-measure on the deployed
  corpus before raising the constant.
- **A query with no words.** "🍕🍕🍕" has no lexeme, so the word signal can't say anything. The rule
  never flags it rather than trusting similarity alone.
- **Stored vectors are float16.** A query that equals a stored vector can come out a hair past 1, so
  the similarity is clamped before it reaches the schema's −1 to 1 range.
- **Two deploys, one contract.** The app on Vercel and the search service on the self-hosted box
  update at different times. The field is optional in the schema, and a test parses an old result
  with the new schema and a new result with the old one.

## Try it

With the local database embedded (`pnpm embed`), run the bench and add your own junk:

```sh
pnpm search:bench --closeness
```

Add three queries to `CLOSENESS_QUERIES`: a misspelling of a job title in the corpus, a word in
another language, and a real skill no ad mentions. Before running, guess each one's best similarity
and whether it gets flagged. The misses tell you which of the two signals you trusted too much.
