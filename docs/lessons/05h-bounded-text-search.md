> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 05h. A ranking that reads every match breaks at 15× the data

> Code at tag [`lesson-05h`](../../../../tree/lesson-05h). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

Word search (lesson 05) found every passage holding any query word, scored each one (lesson 05g's
IDF score), and kept the best 200. That is fine on the pilot, 33,604 passages. The deployed corpus
has 487,041, about 15× more, and every search on the live app timed out at the service's 4 s limit.

The cost of "score every match" grows with the number of matches, and the number of matches grows
with the corpus. For "backend engineer payments" on the production database (measured by the CTO,
Postgres 17 on a spinning-disk self-hosted server): "payment" is in 15,219 passages, "backend" in 15,466,
"engineer" in 193,542. Scoring all three words' passages read 203,668 rows and took **92.7 s**.
Dropping "engineer" as too common (lesson 05) still leaves ~30,000 rows: ~10 s by linear scaling.
Each row costs a random disk read plus its `tsvector`, unpacked again for every query word.

The fix is to make the cost a constant: read at most **2,000 candidate passages**, whatever the
corpus size, and score only those. The question is which 2,000.

## What was built

- [`src/lib/rag/search.ts`](../../../../blob/lesson-05h/src/lib/rag/search.ts): `candidateTiers`,
  `tierSize`, `planTiers` and the new `textQuery`.
- [`scripts/scale-standin.ts`](../../../../blob/lesson-05h/scripts/scale-standin.ts): copies the
  pilot's passages 15 times into a scratch schema (504,060 rows) to time queries at full size.
- [`scripts/text-bench.ts`](../../../../blob/lesson-05h/scripts/text-bench.ts) (cold and warm
  timings), [`scripts/text-compare.ts`](../../../../blob/lesson-05h/scripts/text-compare.ts) (old
  order against new), [`scripts/text-sql.ts`](../../../../blob/lesson-05h/scripts/text-sql.ts) (the
  exact statements, to rerun elsewhere).
- PR: 5h

**Tiers.** A passage holding more of the query's words is a better candidate. The GIN index can
answer AND, OR and NOT over words without reading any table row. So the candidates are read in
tiers: passages holding all the words, then all but one, down to any one. A `LIMIT 2,000` over a
`UNION ALL` of the tiers stops reading once it has enough, and Postgres never starts the tiers it
doesn't reach. When all the matches fit under 2,000, nothing changes: the ranking is exactly the old
one.

**The cut tier.** Usually one tier overflows: "product manager" has ~76,000 passages holding both
words at full size. A plain LIMIT takes the rows in table order, which is the order the crawl wrote
the boards in: all 2,000 would come from the first few companies crawled, and a rebuild would change
them. Instead the plan reads that tier only for jobs whose id falls in the lowest slice of the id
space, sized to fill the cap. Job ids are random UUIDs, so the slice is spread over every company,
and it is the same in every build.

To size the slice you need the tier's size. `count(*)` would read every row, the very cost being
avoided. But a bitmap scan builds its whole bitmap from the index first, and `EXPLAIN ANALYZE`
reports how big it is; with `LIMIT 1` only one row is read. That number is the tier size.

## What was measured

On the 504k stand-in, local Docker (SSD), cold = Postgres buffers evicted and the OS page cache
dropped. `pnpm text:bench --wall`. Old numbers are two runs (they vary a lot cold).

| Query (words searched) | Old: cold · warm | New ranked read: cold · warm | New, whole text side: cold · warm |
|---|---|---|---|
| backend engineer payments (all 3 stems) | 11.0–25.5 s · 4.0–4.2 s | 263 ms · 42 ms | 707 ms · 77 ms |
| backend engineer payments (as the app runs it) | 3.8–8.3 s · 0.8–1.2 s | 186 ms · 29 ms | 291 ms · 48 ms |
| backend python api payments cloud | 7.0–8.1 s · 2.8–5.3 s | 308 ms · 73 ms | 860 ms · 213 ms |
| product manager | 9.2 s · 4.9 s | 147 ms · 32 ms | 375 ms · 60 ms |
| typescript react (rare words) | 0.5–1.5 s · 51–54 ms | 217 ms · 24 ms | 941 ms · 42 ms |

"Whole text side" adds the tier sizing (one `EXPLAIN` per tier, reading the index cold) and the
transaction. The sizing is not free: it reads posting lists, which still grow with the corpus, but
warm, an index entry costs ~0.65 µs (75,960 in 49 ms) against ~24 µs a row (49,875 in 1,186 ms):
~35× less, measured on the stand-in.

**Ranking.** The fixture gold set (`pnpm eval --corpus fixture`) is unchanged, byte for byte: 96.5%
recall@10, MRR 0.904. It can't tell: the fixture has ~1,500 passages, under the cap. Against the old
order (`pnpm text:compare`, 33 real gold queries + 50 bench queries):

| Corpus | Cap | Identical 20 cards | Same #1 | Cards kept | Median overlap of the 200 passages |
|---|---|---|---|---|---|
| Pilot (33.6k) | **2,000 (kept)** | 61 of 81 | 80 of 81 | 94.2% | 95% |
| Pilot | 5,000 | 71 of 81 | 81 of 81 | 98.8% | 100% |
| Stand-in (504k) | **2,000 (kept)** | 60 of 81 | 70 of 81 | 89.4% | 75% |
| Stand-in | 5,000 | 72 of 81 | 74 of 81 | 84.1% | 93% |

At full size, broad two-word queries keep almost none of their old 200 passages ("product manager"
1%, "software engineer" 3%): the old order picked the passages that repeat the words most, and
nothing in the index knows how often a word repeats. Whether that is worse for a job seeker is not
measured: the real gold set has no labels yet. The stand-in's cards are a weak signal (its 14 copies
of each job have no job row, so most cards drop out). 5,000 candidates kept more of the old order
at about twice the cold time; 2,000 was kept because the server reads a row ~3× slower than this laptop.

## Pitfalls

- **The planner fought the LIMIT.** Under a LIMIT, Postgres prices a sequential scan by how soon it
  expects to find enough rows, and its guess for a tsquery is blind. On the fixture it chose one for
  every tier; at full size that reads the whole table. The text side now turns sequential and plain
  index scans off for its own transaction.
- **Parallel Append reorders tiers.** With parallel workers the tiers ran at once and the LIMIT took
  whatever came first: 60 rows read in one run, 106 in the next.
- **Dead rows count.** The index still holds rows updated since the last vacuum, so a tier can look
  bigger than it is and its slice comes out smaller. Never larger, so the cost bound holds.
- **Sizing every tier was slow.** The bottom tiers (any word, minus the rest) are the index's most
  expensive queries. Sizing stops at the first tier that overflows; the 5-word query's whole
  text side went from 3.0 s warm (measured while another query loaded the database) to 0.21 s.

## Try it

```sh
pnpm scale:standin            # ~2 min, ~1.7 GB in schema "scale"
pnpm text:bench --wall
pnpm text:sql "product manager"
```

Change `TEXT_CANDIDATES` to 500 and 20,000, rerun the bench and `pnpm text:compare scale`. Where
does the time stop growing with the cap, and where does the overlap with the old order stop growing?
