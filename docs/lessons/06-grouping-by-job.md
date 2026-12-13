> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 06. The unit of the answer is not the unit of retrieval: grouping by job

> Code at tag [`lesson-06`](../../../../tree/lesson-06). Later fixes don't reach this tag; see `main`
> for the current code.

> **Needs the eval for the quality numbers.** Whether grouping improves recall is a question for the
> gold set of PR 6. Everything below is measured with text search on real tables, no keys.

## The concept

Search returns **chunks**: pieces of an ad, 1,500 characters at most. A person wants **jobs**. If you
take the top 20 chunks and show them, one long ad with ten matching sections takes half the page,
and the second-best job never appears. The earlier project (vagas) measured exactly this: one ad took
ranks 1 to 3 of the top 5 for "card payments", and every recall miss it had was a question with two
right answers where one ad crowded out the other.

The fix has three steps, in this order:

1. **Go deep.** Each search returns 200 chunks, not 20, so there is room for many jobs.
2. **Fuse, then group by job.** After RRF (lesson 05), a job's score is its **best chunk's** score.
   Its other matching chunks are counted and shown, but they add nothing to the score.
3. **Collapse copies.** Companies post the same ad in several cities. Jobs with the same
   `dedupe_key` (a hash of company, title and description) become one card, which lists every copy's
   location and link.

## What was built

- [`src/lib/rag/group.ts`](../../../../blob/lesson-06/src/lib/rag/group.ts): `fuseChunks`,
  `groupByJob` and `collapseCopies`. Pure functions, with table-driven tests in `group.test.ts`.
- [`src/lib/rag/search.ts`](../../../../blob/lesson-06/src/lib/rag/search.ts): calls them, then reads
  the 20 cards' details and every copy that passes the filters, including copies that weren't in the
  200 chunks.
- [`src/lib/rag/search-schema.ts`](../../../../blob/lesson-06/src/lib/rag/search-schema.ts): what a
  card carries. Per job: its best chunk and that chunk's section, its best rank in the vector list and
  in the text list, the fused score, how many of its chunks matched, and its copies. Since PR 5c it
  also carries the matched chunks themselves, best first, at most 5, each with its own two ranks and
  fused score, and how many chunks the job has in all, so the page can say "4 of 9 matched" without
  a second request. `pnpm search "<query>" --passages 1` prints them under card 1.
- PRs: #17, and PR 5c for the matched chunks

## What was measured

**Fixture corpus, text mode, measured** with `pnpm search "delivery driver cargo bike" --mode text`.
The board `trundlepike` has 14 copies of one delivery-driver ad:

| Step | Count |
|---|---|
| Chunks matching | 128 |
| Chunks belonging to the 14 copies | text ranks 1 to 112 |
| Jobs after grouping | 28 |
| Cards after collapsing copies | 8 |
| Rank of the first chunk from a different job | 113 |

Without grouping, the first 112 results are the same ad. With grouping alone, the first 14 cards are
the same ad in 14 cities. With both, it is one card that says "+13 copies".

**The limit of `dedupe_key`, measured.** It collapses only identical descriptions.

| Corpus | Exact copies (same `dedupe_key`) | Near-copies (same company and title, different `dedupe_key`) |
|---|---|---|
| Fixtures | 2 groups, 22 jobs | 4 "Customer Support Associate" ads, slightly reworded: 4 cards (by design) |
| Pilot, 4,191 real jobs | 61 groups, 142 jobs | 176 groups, 441 jobs |

On the pilot, near-copies outnumber exact copies three to one. And some boards put the country into
the title, so not even "same title" catches them: for one query on the pilot, one company's
per-country posts filled 18 of the 20 cards. Grouping by `dedupe_key` is right, and it is not enough.

**What was not measured:** the job score. Best chunk was chosen; the alternative (the sum of a job's
top 3 chunks) rewards long ads that repeat themselves, and may also find jobs whose fit is spread
across sections. That is one row in the eval of PR 6, not an opinion.

## Pitfalls

- **Depth is shared.** 200 chunks sounds like plenty. The 14 copies above used 112 of them. A query
  that matches 30 copies of a long ad could fill the whole list, and the second job would never be
  retrieved. The copies all score alike, so they arrive together.
- **Copies on the card are fetched again.** A card lists every copy that passes the filters, read
  from `jobs` by `dedupe_key`, not just the copies that happened to be retrieved. A copy in another
  country stays off a card filtered to one country. A test checks this with a date filter: 3 of the
  8 "Hub Shift Lead" copies were posted in the last 60 days, and only those 3 are listed.
- **Ranks per job are the best of any chunk.** A job's vector rank and text rank can come from
  different chunks. The card shows both the job's best ranks and its best chunk's own ranks, so the
  panel doesn't claim one chunk did what two did.
- **A normaliser bug found here.** "Jersey City, NJ" is tagged with country `JE` (Jersey, the island)
  as well as `US`. A filter for Europe would match it. It is a PR 2a normaliser issue, logged, not
  fixed in this PR.

## Try it

See what collapsing does, on the fixtures. No keys.

```sh
docker compose up -d db
pnpm dev:setup            # into a fresh, empty database
pnpm search "hub shift lead" --mode text
pnpm search "hub shift lead" --mode text --json | less   # look at jobs[0].copies
pnpm search "senior backend python" --mode text --passages 2   # card 2's matched chunks
```

Then, in `src/lib/rag/search.ts`, replace the call
`collapseCopies(hits, new Map(rows.map((r) => [r.id, r.dedupe_key])))` with
`collapseCopies(hits, new Map())` and run the first command again. Count the cards. Now search for
"customer support" and decide: should the four reworded ads be one card? What rule would you write,
and what would it collapse that it shouldn't?
