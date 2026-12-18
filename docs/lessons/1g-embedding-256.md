> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 1g. Half the dimensions, one rewrite

> Code at tag [`lesson-1g`](../../../../tree/lesson-1g). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A search should read only from memory. On the server, memory means about 1.8 GB of shared buffers.
Lesson 1f moved the embedding and the `tsvector` into the row, so ranking stopped reading TOAST.
That made the heap too big for those 1.8 GB. Lesson 5j stopped reading the text of rows nobody
sees. What was left was the vectors themselves: 1 KB each in the heap, plus an HNSW graph built over
them.

Voyage trains its embeddings so that a prefix of one is itself an embedding ("flexible
dimensions"). Keep the first 256 of the 512 numbers, scale them back to unit length, and the vector
is half the size, in the heap and in the index. What it costs in quality has to be measured, not
assumed.

## What was built

- [`src/lib/embedding-config.ts`](../../../../blob/lesson-1g/src/lib/embedding-config.ts): two
  dimensions now. Voyage is asked for 512, which the query cache keeps. Chunks store and search
  256. `toStoredVector` is the one place a 512-d answer becomes a 256-d vector, for documents and
  queries alike.
- [`drizzle/0004_chunks_embedding_256.sql`](../../../../blob/lesson-1g/drizzle/0004_chunks_embedding_256.sql):
  drops HNSW, converts the column with `l2_normalize(subvector(embedding, 1, 256))` (one table
  rewrite, which also applies 0003's storage), and builds HNSW once.
- [`scripts/sql/eval-dims.sql`](../../../../blob/lesson-1g/scripts/sql/eval-dims.sql) and
  `pnpm eval:dims`: the gate. It is read-only and runs before the migration. For the 10 newest
  cached queries it reports overlap@10 and Spearman between job rankings at 512 and at 256.

## What was measured

The stand-in has 487,032 chunks with random vectors and 62,088 jobs, Postgres 17 on an SSD. The
measured values:

| | 512-d today | 256-d after 0004 |
|---|---|---|
| TOAST pages read per whole search (TOAST cold) | 135 – 1,084 (PR 5j) | **15 – 19** |
| Hot set: chunks heap, its indexes, jobs, term_stats | 1,591 MB (heap 756, HNSW 634) | **1,477 MB** (heap 890, HNSW 386) |
| Migration 0004 | | rewrite 33.5 s + HNSW build 2 min 53 s |
| Gate SQL, 10 queries | | `hnsw200` 1.0 s, `exact` 27.7 s |

At production's size (the server warms 1,806 MB today) the hot set should come to about 1.7–1.75 GB
(estimated). The search quality cost isn't measured yet. No real 512-d vectors exist outside the
server, and random stand-in vectors say nothing about a learned prefix: on them the gate reported
overlap 0.04, exactly as random halves should. The gate runs on the server before the migration.

## Pitfalls

- **A type change resets the column's storage.** `ALTER COLUMN … TYPE` sets the storage back to
  the type's default (`external` for `halfvec`), silently undoing 0003. The fix is a
  `SET STORAGE PLAIN` in the same `ALTER TABLE`. A mutation test proves it: without that clause the
  storage test fails.
- **Don't build the index twice.** A type change rebuilds every index on the column, so HNSW would
  be built at the new size and then again if created later. Dropping it first means one build.
- **Labels decide what gets paid for again.** `chunks.model` stays `voyage-4@512`, because the
  label names the vector's source. Renaming it to `@256` would mark every chunk as needing a new
  embedding.
- **Comparing two HNSW graphs compares their build order.** Tests that compare results across two
  tables now use the exact path.

## Try it

Before migrating a copy of the corpus, run `pnpm eval:dims` and read the summary rows. Then pick one
query whose overlap is lowest and look at which jobs fell out of the top 10, and at which rank they
reappear at 256.
