// `pnpm scale:standin [copies]`: a full-size stand-in for timing the text side (PR 5h).
//
// The local database holds the pilot (~33.6k chunks); production holds ~487k, and the text side's
// cost grew with the number of matching chunks (lesson 05h). This copies the pilot's chunks
// `copies` times (default 15, ~504k rows) into schema `scale`, with term_stats and corpus_stats
// rebuilt there, so `scripts/text-bench.ts` can time a query at full size with `search_path`
// "scale, public".
//
// Only ever schema `scale`: never public's tables, never the eval schema. Copy k > 0 gets a job id
// derived from (job id, k), so each job is k distinct jobs with the same text: every word's chunk
// count is `copies` times the pilot's, and its share (df) is the pilot's, so MAX_DF keeps and drops
// the same words. Copies are written one after another, so a word's chunks are spread across the
// whole heap, as a crawl spreads them. No HNSW index: the vector side is out of scope here.
//
// Text only: reads no key, calls no API.

import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { EMBEDDING_DIMENSIONS } from "../src/lib/embedding-config";
import { rebuildTermStats } from "../src/lib/rag/term-stats";

const SCHEMA = "scale";

async function main(): Promise<void> {
  const copies = Number(process.argv[2] ?? 15);
  // 400: the fixture corpus (1,561 chunks, PR 1f) needs ~312 copies to reach production's size.
  if (!Number.isInteger(copies) || copies < 1 || copies > 400) throw new Error("copies: an integer from 1 to 400");
  // --random-vectors (PR 1f): every copy gets its own random unit vector, so an HNSW index over the
  // stand-in is a graph of distinct points, not hundreds of copies of each one.
  const randomVectors = process.argv.includes("--random-vectors");
  // --dims 512 (PR 1g): random vectors of another dimension, to stand in for the corpus as it was
  // before migration 0004 and time that migration at full size.
  const dimsAt = process.argv.indexOf("--dims");
  const dims = dimsAt >= 0 ? Number(process.argv[dimsAt + 1]) : EMBEDDING_DIMENSIONS;
  if (dims !== EMBEDDING_DIMENSIONS && !randomVectors) throw new Error("--dims needs --random-vectors");
  const handle = connect(resolveDatabaseUrl(process.env), { max: 1 });
  const { sql } = handle;
  try {
    const started = Date.now();
    await sql.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await sql.unsafe(`create schema ${SCHEMA}`);
    // LIKE without INCLUDING GENERATED makes tsv a plain column, filled with the pilot's own values:
    // the same lexemes as to_tsvector would give, without recomputing 500k of them. No defaults:
    // ids are written explicitly, so public's id sequence is never touched.
    await sql.unsafe(`create table ${SCHEMA}.chunks (like public.chunks)`);
    // The deployed row layout, whatever migrations public has had (PR 5k): LIKE copies public's
    // column storage and type, and a local database behind on migrations gave a stand-in with the
    // pre-1f layout, every long chunk's tsv in TOAST, which the server no longer has. Same storage as
    // migration 0003 (embedding PLAIN, tsv MAIN), same dimension as 0004 (or --dims). In one ALTER
    // TABLE, because a type change resets the column's storage (see 0004).
    await sql.unsafe(
      `alter table ${SCHEMA}.chunks alter column embedding type halfvec(${dims}), alter column embedding set storage plain, alter column tsv set storage main`,
    );
    const [pub] = await sql<{ dims: number }[]>`
      select atttypmod as dims from pg_attribute where attrelid = 'public.chunks'::regclass and attname = 'embedding'`;
    if (!randomVectors && pub!.dims < dims) throw new Error(`public.chunks has ${pub!.dims}-d vectors, fewer than ${dims}: use --random-vectors`);
    // Public's vectors cut to the stand-in's dimension as 0004 cuts them (a no-op at equal size).
    const copied = `l2_normalize(subvector(c.embedding, 1, ${dims}))::halfvec(${dims})`;
    // Each copy's jobs too (PR 5j), with the ids the copied chunks carry and a dedupe key of their
    // own, so a whole search() builds its cards from the stand-in and not from public's few jobs.
    await sql.unsafe(`create table ${SCHEMA}.jobs (like public.jobs)`);
    await sql.unsafe(`create table ${SCHEMA}.term_stats (like public.term_stats including all)`);
    await sql.unsafe(`create table ${SCHEMA}.corpus_stats (like public.corpus_stats including all)`);
    await sql.unsafe(`insert into ${SCHEMA}.corpus_stats (id, chunk_count) values (1, 0)`);
    await sql.unsafe(`
      insert into ${SCHEMA}.chunks
      select c.id + k::bigint * 100000000, case when k = 0 then c.job_id else md5(c.job_id::text || k)::uuid end,
             c.position, c.heading, c.text, c.hash, c.model,
             ${randomVectors ? `l2_normalize((select array_agg(random() - 0.5) from generate_series(1, ${dims}) where c.id + k is not null)::vector)::halfvec` : copied},
             c.tsv, c.function, c.seniority,
             c.workplace, c.countries, c.regions, c.salary_max_eur, c.published_at, c.employment_type
      from generate_series(0, ${copies - 1}) as k, public.chunks c
      order by k, c.id`);
    const [cols] = await sql<{ list: string }[]>`
      select string_agg(case attname when 'id' then 'case when k = 0 then j.id else md5(j.id::text || k)::uuid end'
                                     when 'dedupe_key' then 'j.dedupe_key || ''#'' || k'
                                     else 'j.' || quote_ident(attname) end, ', ' order by attnum) as list
      from pg_attribute where attrelid = 'public.jobs'::regclass and attnum > 0 and not attisdropped`;
    await sql.unsafe(`insert into ${SCHEMA}.jobs select ${cols!.list} from generate_series(0, ${copies - 1}) k, public.jobs j`);
    await sql.unsafe(`alter table ${SCHEMA}.jobs add primary key (id)`);
    await sql.unsafe(`create index on ${SCHEMA}.jobs (dedupe_key)`);
    await sql.unsafe(`create index on ${SCHEMA}.jobs (company_slug)`);
    await sql.unsafe(`analyze ${SCHEMA}.jobs`);
    await sql.unsafe(`alter table ${SCHEMA}.chunks add primary key (id)`);
    await sql.unsafe(`create unique index on ${SCHEMA}.chunks (job_id, hash)`);
    await sql.unsafe(`create index on ${SCHEMA}.chunks using gin (tsv)`);
    // The filter columns' indexes (PR 5t), as schema.ts declares them on public.chunks: without them
    // a filtered count or tier read on the stand-in takes plans production never runs.
    for (const cols of ["job_id", "published_at", "salary_max_eur", "function, seniority", "employment_type"]) {
      await sql.unsafe(`create index on ${SCHEMA}.chunks (${cols})`);
    }
    for (const col of ["countries", "regions"]) await sql.unsafe(`create index on ${SCHEMA}.chunks using gin (${col})`);
    await sql.unsafe(`vacuum analyze ${SCHEMA}.chunks`);
    console.log(`chunks copied ×${copies} and indexed in ${Date.now() - started} ms`);
  } finally {
    await handle.close();
  }
  // A second connection with the stand-in first on the path, so the rebuild reads scale.chunks.
  const scaled = connect(resolveDatabaseUrl(process.env), { max: 1, searchPath: `${SCHEMA}, public` });
  try {
    const r = await rebuildTermStats(scaled.sql);
    const [size] = await scaled.sql<{ heap: string; total: string; gin: string }[]>`
      select pg_size_pretty(pg_relation_size('scale.chunks')) as heap,
             pg_size_pretty(pg_total_relation_size('scale.chunks')) as total,
             pg_size_pretty(pg_relation_size(
               (select indexrelid from pg_index where indrelid = 'scale.chunks'::regclass
                and indexrelid::regclass::text like '%tsv%'))) as gin`;
    console.log(`term_stats: ${r.terms} terms over ${r.chunkCount} chunks in ${r.ms} ms`);
    console.log(`scale.chunks: heap ${size?.heap}, total ${size?.total}, GIN tsv ${size?.gin}`);
  } finally {
    await scaled.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
