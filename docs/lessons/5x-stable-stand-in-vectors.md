> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5x. A seed is only as stable as its key

> Code at tag [`lesson-5x`](../../../../tree/lesson-5x). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Our tests need vectors but must not pay for embeddings, so they use **stand-in vectors**: random
numbers from a seeded generator. The same seed always gives the same vector, which sounds
deterministic. It is only as deterministic as the seed. Ours was the chunk's database id, and the
crawl that builds the test database runs two workers, so a chunk gets another id on each build. Same
corpus, same code, other vectors, other neighbours.

The fix is to seed from what the row *is* (its natural key), not from where it landed. There is a
second half: ask whether the assertion was true at all, or only true for most seeds.

## What was built

- [`corpus.ts`](../../../../blob/lesson-5x/src/lib/rag/test-support/corpus.ts):
  `fillStandInVectors` seeds by `(job_id, hash)`, which is unique on `chunks` and the same on every
  build. `search-late-text.test.ts` had a private copy of this idea; it now uses the shared one.
- [`stand-in-vectors.test.ts`](../../../../blob/lesson-5x/src/lib/rag/stand-in-vectors.test.ts):
  builds the fixture twice, with ids that never overlap, and compares every vector.
- [`search.test.ts`](../../../../blob/lesson-5x/src/lib/rag/search.test.ts): the failing test now
  asserts what the ranking promises.
- PR: #PRNUM (issue #31).

The failure wasn't a tie. The test expected the chunk nearest to the query to be first on its card.
But the search is hybrid: Reciprocal Rank Fusion adds `1 / (60 + rank)` for each list a chunk is in,
and "OCaml" is a rare word, so the text rank counts twice. In CI:

| Chunk | Vector rank | Text rank | Fused score |
|---|---|---|---|
| 630, the nearest | 1 | 5 | 1/61 + 2/65 = 0.04716 |
| 633, same job | 3 | 1 | 1/63 + 2/61 = 0.04866 |

633 should win. The search was right and the test was wrong. It now checks that the nearest chunk is
on the card at vector rank 1, that every chunk's two ranks match the raw lists, and that the card is
in score order.

## What was measured

All measured, on local Postgres 17 with stand-in vectors. "Named test" is
`pnpm vitest run src/lib/rag/search.test.ts -t "not swapped"`.

| Variant | Metric | Value | Command |
|---|---|---|---|
| Seeded by id | chunks whose vector changed between two builds | 1,561 of 1,561 | `pnpm vitest run src/lib/rag/stand-in-vectors.test.ts`, with the seed put back to `r.id` |
| Seeded by key | the same | 0 | the same, as committed |
| Seeded by id | starting ids where the old assertion fails | 27 of 3,000 (0.9%) | throwaway in-memory scan of the fused scores, not committed |
| Seeded by id, ids set as in CI | named test, old assertion | fails: got 633, expected 630 | named test, ids renumbered as in "Try it" |
| Seeded by key, same ids | named test, old assertion | passes | same |
| Seeded by id, same ids | named test, new assertion | passes | same |
| Seeded by key | named test on fresh builds | 20 of 20 pass | named test, 20 times |
| Seeded by key | time to fill 32,781 chunks | 6.9 s and 6.9 s (by id: 8.2 s and 11.3 s) | throwaway script on the fixture copied 21 times, not committed |

The fill times are two runs each on a busy laptop: they show the hash costs nothing noticeable, not
that it is faster.

Stable vectors alone would have turned the test green. We didn't stop there, because the old
assertion would then have passed only because these particular vectors happen to agree with it.

## Pitfalls

- **A 0.9% failure hides well.** Our first 200 starting ids all passed. What found it was working out
  the condition (a sibling with a top text rank *and* a vector rank under about 10) and computing
  only that, in memory, for 3,000 starts.
- **Shifting the id sequence isn't a reproduction.** With two workers the order changes too. We
  renumbered every chunk in a fixed order after the crawl; then the same start gave the same result.
- **A hash can collide, an id can't.** The seed is 32 bits. In 20 sets of 33,000 keys we counted 2
  collisions, so about one large bench database in ten has two chunks with the same vector. The
  fixture has none, and the test checks it.

## Try it

Bring the CI failure back (10 minutes). In `corpus.ts`, seed with `Number(r.id)` instead of
`seedOf(r.key)`. In `search.test.ts`, add this after `loadFixtureCorpus(db.sql)`:

```ts
await db.sql`update chunks set id = id + 100000000`;
await db.sql`update chunks c set id = o.n + 594 from (
  select id, row_number() over (order by job_id, position, hash) n from chunks) o where o.id = c.id`;
```

Then run the two tests:

```sh
pnpm vitest run src/lib/rag/search.test.ts -t "not swapped"
pnpm vitest run src/lib/rag/stand-in-vectors.test.ts
```

The first passes, since its assertion no longer depends on luck. Put back
`expect(card.matchedChunks![0]).toMatchObject({ id: target.id, vectorRank: 1 })` and it fails with
630 and 633, as CI did. The second fails for every chunk, whatever the ids: that is the test that
guards the seed.
