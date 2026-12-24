> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 03. Embeddings in Postgres: document vs query, dimensions, `halfvec`, HNSW

> Code at tag [`lesson-03`](../../../../tree/lesson-03). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

An **embedding** is a list of numbers a model gives a text, so that texts about the same thing get
lists that point the same way. To search by meaning, embed the question and find the chunks (lesson
02) at the smallest **cosine distance**.

Four choices decide its cost and quality:

- **Document or query.** A question doesn't look like the passage that answers it. Voyage's API
  takes an [`input_type`](https://docs.voyageai.com/docs/embeddings) and puts a different
  instruction before each kind of text.
- **Dimensions.** How many numbers per vector. Fewer means less memory, and possibly worse answers.
- **`halfvec`.** [pgvector's type](https://github.com/pgvector/pgvector#half-precision-vectors) that
  stores each number in 2 bytes, where `vector` uses 4. It needs pgvector 0.7.0 or later.
- **[HNSW](https://github.com/pgvector/pgvector#hnsw).** An index that is a graph: it walks towards
  close vectors instead of comparing them all. It is fast because it skips most of the table, and
  approximate for the same reason.

## What was built

- [`src/lib/rag/voyage.ts`](../../../../blob/lesson-03/src/lib/rag/voyage.ts): one `fetch`, no SDK.
  `inputType` is required, so no caller can forget it.
- [`embedder.ts`](../../../../blob/lesson-03/src/lib/rag/embedder.ts) sends chunks as `"document"`;
  [`query-cache.ts`](../../../../blob/lesson-03/src/lib/rag/query-cache.ts) sends searches as
  `"query"` and keeps the vector.
- [`src/lib/embedding-config.ts`](../../../../blob/lesson-03/src/lib/embedding-config.ts): Voyage is
  asked for 512 numbers, and `toStoredVector` keeps the first 256, scaled back to length 1, for
  documents and queries alike.
- [`src/lib/db/schema.ts`](../../../../blob/lesson-03/src/lib/db/schema.ts): the `halfvec` column
  and its HNSW index.
- [`drizzle/0004_chunks_embedding_256.sql`](../../../../blob/lesson-03/drizzle/0004_chunks_embedding_256.sql):
  from 512 to 256.
- PRs: 1, 4a, 4b, 1g (`docs/plan.md`).

The first half of an embedding is not normally a usable embedding. Voyage trains its models so that
it is, and [documents it](https://docs.voyageai.com/docs/flexible-dimensions-and-quantization) for
the first 256, 512 and 1,024 numbers.

## What was measured

**Size**, measured with random vectors: an index's size follows the row count and the dimensions,
not the meaning.

| | 512 | 256 | Source and command |
|---|---|---|---|
| One stored vector | 1,032 B | 520 B | lesson 1f; "Try it" below |
| 33,625 vectors alone, table | 38.0 MB | 19.0 MB | `docs/company/decisions.md`; no command was recorded |
| 33,625 vectors, HNSW | 43.8 MB | 26.7 MB | same |
| 487,032 chunks, HNSW | 634 MB | 386 MB | lesson 1g; `pnpm scale:standin 312 --random-vectors` |

A table of only vectors halves. The indexes shrank by about 39%, probably because the graph's links
and page overhead stay the same size (inferred, not measured). The real table, with its text, *grew*
from 756 to 890 MB: the change also moved values in from a side table (lessons 1f and 1g).

**Quality**, measured on real ads: 15 questions, hybrid search (words and vectors together, lesson
05). A **card** is one job on the results page, and 71 were shown. **Right in the top 5** is the
share of the first five cards that a person graded right. **MRR** is higher when the first right
card is nearer the top (lesson 07). `pnpm eval --corpus snapshot --mode hybrid`, with `--dims 512`
for the first row:

| | Right in the top 5 | MRR | Cards nobody graded | Source |
|---|---|---|---|---|
| 512 (lost: too big) | 68.0% | 0.817 | 6 of 71 | lesson 06d; this run was never saved as a row |
| 256 (chosen) | 49.3% | 0.741 | 22 of 71 | `eval/results.json`, commit `12c875c` |

**256 was chosen for memory, before anyone had measured its quality.** The search has to fit in
about 1.8 GB on the server, and at 512 it was estimated at 2.24 GB (lesson 1f). Two days after the
merge it was measured, and 256 scored lower.

How much lower is not known: ungraded cards count as not right, so 49.3% is a floor, and the ceiling
is 78.7%. Lesson 07 explains.

**Not measured here:** 1,024 dimensions, leaving out `input_type`, and `vector` against `halfvec`.

## Pitfalls

- **Going back is slow.** Migration 0004 keeps no copy of the 512-number vectors, so undoing it
  means embedding every chunk again. One run over 380,579 chunks took 48,529,338 tokens and about 27
  hours (`docs/company/factory-log.md`). It would still be free: the log's last total is about 67.4
  million of our 200 million free tokens, before the newest crawls.
- **Different sizes fail loudly, different models don't.** A 256 query against a 512 column raises
  an error (lesson 06d). Two unrelated models of the same size raise nothing and return nonsense. So
  every vector carries its source's label, `voyage-4@512`, and the query cache's key includes it.

## Try it

See when cutting a vector is safe. No keys: you need `psql` and a Postgres with pgvector. The tables
are temporary and vanish when `psql` exits; the `vector` extension stays installed. With your own
Postgres, skip the first line and change the address in the second.

```sh
docker compose up -d db
export DATABASE_URL=postgres://jobsrag:jobsrag@localhost:55432/jobsrag

cat > /tmp/cut.sql <<'SQL'
\set QUIET on
set client_min_messages = warning;
create extension if not exists vector;
select setseed(0.42) \g /dev/null
-- 5,000 chunks and 20 queries of random numbers. The higher `fade`, the smaller the later numbers.
create temp table v as
  select i as id, (select array_agg((random() - 0.5) * power(d, -(:fade)::float8) order by d)
                   from generate_series(1, 512) d where i > 0)::halfvec(512) as v512
  from generate_series(1, 5020) i;
alter table v add v256 halfvec(256);
update v set v256 = l2_normalize(subvector(v512, 1, 256))::halfvec(256);
create temp table q as select * from v where id > 5000;
delete from v where id > 5000;
-- No index exists yet, so these top 10s are exact.
create temp table exact as select q.id, q.v512,
  array(select id from v order by v.v512 <=> q.v512 limit 10) as top512,
  array(select id from v order by v.v256 <=> q.v256 limit 10) as top256 from q;
create index i512 on v using hnsw (v512 halfvec_cosine_ops);
create index i256 on v using hnsw (v256 halfvec_cosine_ops);
set enable_seqscan = off; -- from here, 512 is searched through its graph
create temp table graph as select id,
  array(select id from v order by v.v512 <=> exact.v512 limit 10) as top512 from exact;
select :fade as fade,
  (select pg_column_size(v512) || ' / ' || pg_column_size(v256) from v limit 1) as vector_bytes,
  pg_relation_size('i512') / 1024 || ' / ' || pg_relation_size('i256') / 1024 as hnsw_kb,
  round(avg(cardinality(array(select unnest(e.top512) intersect select unnest(e.top256)))) / 10, 2) as cut_keeps,
  round(avg(cardinality(array(select unnest(e.top512) intersect select unnest(g.top512)))) / 10, 2) as hnsw_finds
from exact e join graph g using (id);
SQL

for fade in 0 0.5 1; do psql "$DATABASE_URL" -v fade=$fade -f /tmp/cut.sql; done
```

`cut_keeps` is the share of the exact top 10 at 512 that is still in the top 10 at 256. `hnsw_finds`
is the share the graph finds without cutting anything. We got 0.20 and about 0.5 at `fade` 0, then
0.89 and 0.99 at 0.5. `hnsw_finds` and the index size move a little on every run, because the graph
is built with random numbers of its own.

At `fade` 0 every number matters equally, and half of them can't stand in for the whole. Voyage's
training puts more of the meaning first, which `fade` imitates. Only an eval shows what Voyage's own
vectors lose.

Then, in `/tmp/cut.sql`, add the line `set hnsw.ef_search = 200;` after the `enable_seqscan` line,
and run the `for` loop again. At `fade` 0, `hnsw_finds` rises (to about 0.9 for us) and `cut_keeps`
stays at 0.20. The index's loss can be bought back with a longer walk; the cut's can't. Lesson 04
starts here: what the graph does once there's a filter.
