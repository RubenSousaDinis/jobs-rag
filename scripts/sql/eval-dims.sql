-- eval-dims.sql: does searching at 256 dimensions find the jobs 512 finds? PR 1g (#68).
--
-- Run BEFORE migration 0004, while chunks still hold their 512-d vectors:
--   psql -f scripts/sql/eval-dims.sql          (or `pnpm eval:dims`, which runs this same file)
-- Read-only: SET and SELECT only, no psql variables, no temp tables. Queries: the 10 most recent
-- query_cache rows with a voyage-4@512 vector; each is shown as the first 12 hex digits of its
-- hash, never its text.
--
-- For each query, both sides of the comparison use the vector side only (no words, no filters),
-- and a job's distance is its nearest chunk's:
--   512  the query and chunk vectors as stored;
--   256  both cut the way migration 0004 and toStoredVector cut them: the first 256 values,
--        renormalised.
-- Per query: overlap@10 (share of 512's top-10 jobs also in 256's top-10) and Spearman's rho over
-- 512's top-10 jobs (their order at 512 against their order at 256 among themselves; 1 = same
-- order). Then a summary row: the mean of each, and the worst overlap.
--
-- Two statements, the same output. Each must finish in 120 s on the server:
--   1. method 'hnsw200': the 200 nearest chunks at 512 by the HNSW index, re-ranked at 256. Fast.
--      Biased towards agreement: a job 256 would rank in its top 10 but whose chunks are not in
--      512's top 200 can't appear, so overlap@10 is an upper bound.
--   2. method 'exact': every chunk at both dimensions, no index, no bias. One pass over chunks
--      for all 10 queries; it reads every vector, TOAST included, so it may be the slow one. If
--      it hits the timeout, statement 1's numbers still stand, with their bias.

set hnsw.ef_search = 200;

with q as (
  select left(hash, 12) as id, embedding as v512, l2_normalize(subvector(embedding, 1, 256)) as v256
  from query_cache
  where model = 'voyage-4@512' and embedding is not null
  order by created_at desc, hash
  limit 10
), chunk_d as (
  select q.id, c.job_id,
         c.embedding <=> q.v512 as d512,
         l2_normalize(subvector(c.embedding, 1, 256)) <=> q.v256 as d256
  from q cross join lateral (
    select job_id, embedding from chunks where embedding is not null
    order by embedding <=> q.v512 limit 200
  ) c
), job_d as (
  select id, job_id, min(d512) as d512, min(d256) as d256 from chunk_d group by id, job_id
), ranked as (
  select id, job_id,
         row_number() over (partition by id order by d512, job_id) as r512,
         row_number() over (partition by id order by d256, job_id) as r256
  from job_d
), top512 as (
  select id, r512, row_number() over (partition by id order by r256) as r256_within
  from ranked where r512 <= 10
), per_query as (
  select r.id,
         (select count(*) from ranked x where x.id = r.id and x.r512 <= 10 and x.r256 <= 10) / 10.0 as overlap_at_10,
         (select 1 - 6 * sum((t.r512 - t.r256_within) ^ 2) / nullif(count(*) * (count(*) ^ 2 - 1), 0)
          from top512 t where t.id = r.id) as spearman
  from (select distinct id from ranked) r
)
select 'hnsw200' as method, id as query, round(overlap_at_10, 2) as overlap_at_10, round(spearman::numeric, 3) as spearman
from per_query
union all
select 'hnsw200', 'summary: mean (worst overlap ' || coalesce(round(min(overlap_at_10), 2)::text, '-') || ', ' || count(*) || ' queries)',
       round(avg(overlap_at_10), 2), round(avg(spearman)::numeric, 3)
from per_query
order by 1, 2;

with q as (
  select left(hash, 12) as id, embedding as v512, l2_normalize(subvector(embedding, 1, 256)) as v256
  from query_cache
  where model = 'voyage-4@512' and embedding is not null
  order by created_at desc, hash
  limit 10
), chunk_d as (
  select q.id, c.job_id,
         c.embedding <=> q.v512 as d512,
         c.e256 <=> q.v256 as d256
  from (select job_id, embedding, l2_normalize(subvector(embedding, 1, 256)) as e256
        from chunks where embedding is not null) c
  cross join q
), job_d as (
  select id, job_id, min(d512) as d512, min(d256) as d256 from chunk_d group by id, job_id
), ranked as (
  select id, job_id,
         row_number() over (partition by id order by d512, job_id) as r512,
         row_number() over (partition by id order by d256, job_id) as r256
  from job_d
), top512 as (
  select id, r512, row_number() over (partition by id order by r256) as r256_within
  from ranked where r512 <= 10
), per_query as (
  select r.id,
         (select count(*) from ranked x where x.id = r.id and x.r512 <= 10 and x.r256 <= 10) / 10.0 as overlap_at_10,
         (select 1 - 6 * sum((t.r512 - t.r256_within) ^ 2) / nullif(count(*) * (count(*) ^ 2 - 1), 0)
          from top512 t where t.id = r.id) as spearman
  from (select distinct id from ranked) r
)
select 'exact' as method, id as query, round(overlap_at_10, 2) as overlap_at_10, round(spearman::numeric, 3) as spearman
from per_query
union all
select 'exact', 'summary: mean (worst overlap ' || coalesce(round(min(overlap_at_10), 2)::text, '-') || ', ' || count(*) || ' queries)',
       round(avg(overlap_at_10), 2), round(avg(spearman)::numeric, 3)
from per_query
order by 1, 2;
