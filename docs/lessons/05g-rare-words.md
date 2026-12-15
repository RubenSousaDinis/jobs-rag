> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 05g. Rare words should count for more

> Code at tag [`lesson-05g`](../../../../tree/lesson-05g). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Someone searched the live app for "backend engineer ruby remote". They got 20 jobs, and none of
them mentioned Ruby, although 18 jobs in the pilot corpus do. The word that carried the meaning
was the one the search ignored.

Postgres full-text ranking (`ts_rank_cd`) has no idea how rare a word is. Every query word counts
the same, so a passage that says "remote" three times beats a passage that names Ruby once. Lesson
05 already dropped the very common words (more than 10% of passages). That stops "engineer" from
flooding the list, but it does nothing for the words in between: "remote" (8.2% of passages) and
"backend" (2.9%) still count as much as "ruby" (0.15%).

The fix is an old one from search engines: **inverse document frequency** (IDF). A word's weight
is ln(1 / df), where df is the share of passages that contain it. "ruby" weighs 6.5, "backend"
3.5, "remote" 2.5. A passage's score is the sum of the weights of the query words it contains,
each multiplied by 1 + ln(how many times it says it).

## What was built

- [`src/lib/rag/search.ts`](../../../../blob/lesson-05g/src/lib/rag/search.ts): `termWeight` and
  the new `order by` in `textQuery`. The document frequencies were already computed for the
  common-word rule (`term_stats`), so the weights cost no extra query.
- [`src/lib/rag/group.ts`](../../../../blob/lesson-05g/src/lib/rag/group.ts) and `rareTextList` in
  `search.ts`: the third RRF list in hybrid.
- [`eval/named-skill.ts`](../../../../blob/lesson-05g/eval/named-skill.ts): a series of 20
  questions, "<role> <tech>", over 18 technologies that are each in less than 2% of passages.
- [`scripts/eval-skills.ts`](../../../../blob/lesson-05g/scripts/eval-skills.ts):
  `pnpm eval:skills`, which runs that series on a real corpus and saves a row.
- PR: 5g

## What was measured

Two series. The fixture gold set (`pnpm eval`, 30 hand-labelled questions on synthetic ads) is the
gate: its numbers may not drop. The new named-skill series runs on the pilot snapshot (4,190 real
jobs). It has no hand labels: a job counts as relevant when one of its passages contains the tech
as a whole word. That is a **proxy**. It checks that a rare word pulls its jobs up; it cannot check
that the jobs are good.

All measured in word-search (text) mode, $0, with `pnpm eval --corpus fixture` and
`pnpm eval:skills --corpus pilot --mode text`.

| Variant | Fixture recall@10 · hit@10 · MRR | Pilot series precision@10 · recall@20 | "backend engineer ruby remote": Ruby jobs in 20 |
|---|---|---|---|
| Before (`ts_rank_cd`) | 96.5% · 96.7% · 0.840 | 43.5% · 48.7% | 0 |
| **Kept: IDF × (1 + ln count)** | 96.5% · 96.7% · 0.904 | 78.5% · 74.0% | 5 (first at rank 5) |
| Lost: IDF, presence only | 94.7% · 96.7% · 0.904 | 93.0% · 98.0% | 15 (first at rank 2) |
| Lost: BM25 saturation, k1 = 1.2 / 2 / 3 | 94.7% recall each | 90.5% / 80.5% / 78.5% precision | 6 / 5 / 5 |
| Lost: BM25 saturation, k1 = 5 | 96.5% · 96.7% · 0.904 | 75.5% · 69.9% | 2 |
| Lost: IDF × count (no saturation) | 96.5% · 96.7% · 0.881 | 50.0% · 56.7% | 1 |

The BM25 and plain-count rows were runs without `--save`; the other three are saved rows.

The variant that did best on the real-ads series lost on the gate. "Presence only" scores a passage
by which words it contains, not how often. On the fixture it lost M02, "reduce food waste in
supermarkets": its right answer never says "reduce", "waste" or "supermarket", only "food", many
times. With presence only, any passage that contains one of the rarer words by chance ranks above
it, and the answer fell from rank 2 to rank 12. The logarithm gives a little credit back for
repetition, enough to keep M02 at rank 8, and it costs a lot on the series (93.0% → 78.5%).

### Then the fusion drowned it again

The live app doesn't run word search alone. It runs hybrid: vector search and word search, merged
by reciprocal rank fusion (RRF, lesson 05). In RRF a chunk scores 1/(60 + rank) for each list it is
in. A chunk the vector side ranked 1st, with any word match at rank 30 ("backend"), scores 1/61 +
1/90. A Ruby chunk at word rank 1 that the vector side never returned scores only 1/61. The vector
side has no idea that "ruby" is the point of the query.

The fix adds a third list to the fusion: the word-search hits that contain a **rare** query word (in
fewer than 1% of passages), in word-search order. It's as if a third judge only ranks the
passages that name the rare skill. It only applies in hybrid. In text mode the word order already
weighs rarity, so the text numbers above don't move.

Measured in hybrid on the pilot with `pnpm eval:skills --corpus pilot --mode hybrid` (query vectors
from the cache, 0 new Voyage tokens):

| Fusion | Series precision@10 · recall@20 | "backend engineer ruby" + remote filter: Ruby ranks |
|---|---|---|
| Before (two lists) | 76.0% · 71.9% | 2, 5, 6, 17 |
| **Kept: third list of rare-word hits** | 88.0% · 89.6% | 1, 2, 3, 4, 5, 8, 10 |
| Lost: the whole word list counted twice | 77.5% · 77.8% | (not better) |

Counting the whole word list twice barely helped, because it also doubles the credit of the common
words. Only the passages with the rare word should get the extra vote.

The fixture gate can't run in hybrid yet: the fixture corpus has no committed vectors (PR 4c).

Speed: the text side's median went from 5.5 ms to 11.4 ms on the pilot (`pnpm search:bench
--text`, 50 queries), p95 from 29 ms to about 65 ms.

## Pitfalls

- **The proxy shares the text side's view.** Relevance is "the word is in the passage", which is
  exactly what word search finds. A perfect score here would not mean the search understands
  anything. It only means the rare word is no longer ignored.
- **Counting occurrences cheaply.** The obvious way, `unnest(tsv)`, expands every word of every
  matching passage: about 245 ms on the worst pilot query against 52 ms before. `ts_rank_cd` of a
  single word, with the heading and body weights both set to 1, returns exactly that count. It was
  checked against the positions on 4,210 words, and the tests check it too. That form takes about
  110 ms.
- **Stemming makes its own rare words.** "ruby" stems to `rubi`, and so does the company name
  "Rubie". The query "ruby" alone still shows five Rubie ads first, in text mode and in hybrid. IDF
  can't fix that: the stem is the same, so to Postgres they are one word. A fix would check the word
  as typed against the passage, and is left for another PR.
- **A recorded LLM answer depends on retrieval.** The CV match replay test sends the retrieved
  passages to the model, and its recording is keyed by the exact request. A change in ranking
  makes the old recording miss, and it can only be recorded again with a paid call.
- **A fix on one side can vanish after fusion.** The first round of this PR fixed word search and
  measured only word search. In hybrid, the bug query with the remote filter still had Ruby jobs at
  2, 5, 6 and 17. Measure the mode users get.

## Try it

Restore any corpus into a throwaway database, then run the series before and after changing
`termWeight` to return 1 for every word:

```sh
DATABASE_URL=postgres://jobsrag:jobsrag@localhost:55432/jobsrag_eng_you pnpm eval:skills --corpus mine --mode text
```

Look at the ranks of "backend engineer ruby remote" in both runs. Then try `termWeight` returning
ln(1 / df) squared. Does a stronger weight help the series, and what does it do to M02 in
`pnpm eval --corpus fixture`?
