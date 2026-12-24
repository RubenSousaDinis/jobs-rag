> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 03. Embeddings in Postgres: document vs query, dimensions, `halfvec`, HNSW

> Code at tag [`lesson-03`](../../../../tree/lesson-03). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

An **embedding** is a list of numbers a model gives a text, so that texts about the same thing get
lists that point the same way. Search by meaning is then arithmetic: embed the question, and find
the chunks (lesson 02) whose vectors have the smallest **cosine distance** to it.

Four choices decide what that costs and how well it works:

- **Document or query.** A question doesn't look like the passage that answers it. Voyage's API takes
  an `input_type` and puts a different hidden instruction before each kind of text.
- **Dimensions.** How many numbers per vector. Fewer means less memory, and possibly worse answers.
- **`halfvec`.** pgvector's type that stores each number in 2 bytes, where `vector` uses 4.
- **HNSW.** An index that is a graph: it walks towards close vectors instead of comparing them all.
  It is fast because it skips most of the table, and approximate for the same reason.

## What was built

- [`src/lib/rag/voyage.ts`](../../../../blob/lesson-03/src/lib/rag/voyage.ts): one `fetch`, no SDK.
  `inputType` is a required argument, so no caller can forget it. An answer of the wrong length is
  refused here, not later by the database.
- [`src/lib/rag/query-cache.ts`](../../../../blob/lesson-03/src/lib/rag/query-cache.ts): embeds a
  search as `"query"` and keeps the vector, so the same search isn't paid for twice. Chunks go
  through [`embedder.ts`](../../../../blob/lesson-03/src/lib/rag/embedder.ts) as `"document"`.
- [`src/lib/embedding-config.ts`](../../../../blob/lesson-03/src/lib/embedding-config.ts): the model
  and both sizes. Voyage is asked for 512 numbers; `toStoredVector` keeps the first 256 and scales
  them back to length 1. Documents and queries are both cut there, so they can't differ.
- [`src/lib/db/schema.ts`](../../../../blob/lesson-03/src/lib/db/schema.ts): the `halfvec` column and
  its HNSW index, `halfvec_cosine_ops`.
- [`drizzle/0004_chunks_embedding_256.sql`](../../../../blob/lesson-03/drizzle/0004_chunks_embedding_256.sql):
  the move from 512 to 256.
- PRs: 1 (schema), 4a (client), 4b (filling the vectors), 1g (256). Rows in `docs/plan.md`.

A prefix of a vector is not normally a smaller vector. It works here because Voyage documents that
its first k numbers form a valid k-number embedding.

## What was measured

**Size**, all measured with random vectors, because an index's size follows the row count and the
dimensions, not the meaning:

| | 512 | 256 | Source |
|---|---|---|---|
| One stored vector | 1,032 B | 520 B | lesson 1f; "Try it" below prints it |
| 33,625 vectors, table | 38.0 MB | 19.0 MB | `docs/company/decisions.md`, storage |
| 33,625 vectors, HNSW | 43.8 MB | 26.7 MB | same |
| 487,032 chunks, HNSW | 634 MB | 386 MB | lesson 1g |

Half the numbers is half the table, but not half the index: these HNSW indexes shrank by about 39%.
What is left per vector is the graph's links and page overhead, and those don't get shorter.

**Quality**, measured on real ads and real vectors: 15 questions, hybrid search, 71 cards shown.

| | Right in the top 5 | MRR | Cards nobody graded | Source |
|---|---|---|---|---|
| 512 (lost: too big) | 68.0% | 0.817 | 6 of 71 | lesson 06d; this run was never saved as a row |
| 256 (chosen) | 49.3% | 0.741 | 22 of 71 | `eval/results.json`, commit `12c875c` |

**256 scored worse and was chosen anyway**, for memory. The search has to fit in about 1.8 GB on the
server, and at 512 it was estimated at 2.24 GB (lesson 1f).

How much worse is not known. The graded cards came from the 512 search, and an ungraded card counts
as not right, so 49.3% is a floor. If all 22 were right it would be 78.7%. Fifteen questions are also
few. Lesson 07 explains both limits.

**Not measured here:** 1,024 dimensions; `input_type` against leaving it out; `vector` against
`halfvec` on real ads. We follow Voyage's documentation on the second and have no number for it.

## Pitfalls

- **The size was changed before its cost was known.** Lesson 1g says the quality cost "isn't
  measured yet". The first number came two days after its merge, in PR 6d.
- **Going back costs money.** Migration 0004 keeps no copy of the 512-number vectors. Undoing it means
  embedding every chunk again: one run over 380,579 chunks used 48,529,338 tokens
  (`docs/company/factory-log.md`), against a free allowance of 200 million.
- **The label names the source, not the stored size.** Chunks at 256 are still labelled
  `voyage-4@512`. Renaming it would mark every chunk as needing a new, paid embedding.
- **Different sizes fail loudly.** A 256 query against a 512 column raises `different halfvec
  dimensions 512 and 256` (lesson 06d). Two models of the *same* size would raise nothing and return
  nonsense, which is why the label is part of the cache key.

## Try it

See when cutting a vector is safe. No keys. You need `psql` and any Postgres with pgvector. Everything
lives in temporary tables, which vanish when `psql` exits. With your own Postgres, skip the
first line and put your database's address in the second.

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

At `fade` 0 every number matters equally and half of them can't stand in for the whole. A model
trained for shorter vectors puts more of the meaning first, which `fade` imitates. It says nothing
about how much Voyage's vectors lose: only an eval on real ones does.

Then, in `/tmp/cut.sql`, add the line `set hnsw.ef_search = 200;` after the `enable_seqscan` line,
and run the `for` loop again. At `fade` 0, `hnsw_finds` rises (to about 0.9 for us) and `cut_keeps`
stays at 0.20. One loss is the index's, and you can buy it back with a longer walk. The other is in
the data. Lesson 04 starts here: what the graph does once there's a filter.
