// `pnpm storage:report`: what the stored corpus weighs, for the storage decision of spec §0.
// PR 3. Read-only: counts, distributions and relation sizes, never any ad text.
//
// Run `vacuum analyze` first for stable sizes; the report says whether vectors are present, since
// before PR 4b every `embedding` is null and the sizes are text-side only.

import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

async function main(): Promise<void> {
  const handle = connect(resolveDatabaseUrl(process.env), { max: 1 });
  const { sql } = handle;
  try {
    const [c] = await sql<
      { jobs: number; chunks: number; embedded: number; companies_with_jobs: number; distinct_dedupe: number }[]
    >`
      select (select count(*)::int from jobs) as jobs,
             (select count(*)::int from chunks) as chunks,
             (select count(*)::int from chunks where embedding is not null) as embedded,
             (select count(distinct company_slug)::int from jobs) as companies_with_jobs,
             (select count(distinct dedupe_key)::int from jobs) as distinct_dedupe`;
    if (!c) throw new Error("no counts");

    const [perJob] = await sql<{ mean: number; median: number; p90: number; max: number }[]>`
      with n as (select count(*) as k from chunks group by job_id)
      select avg(k)::float as mean,
             percentile_cont(0.5) within group (order by k)::float as median,
             percentile_cont(0.9) within group (order by k)::float as p90,
             max(k)::int as max
      from n`;

    const [size] = await sql<
      { min: number; p10: number; p25: number; median: number; p75: number; p90: number; max: number; mean: number; under200: number; total_chars: number }[]
    >`
      with s as (select length(text) as l from chunks)
      select min(l)::int as min,
             percentile_cont(0.1) within group (order by l)::float as p10,
             percentile_cont(0.25) within group (order by l)::float as p25,
             percentile_cont(0.5) within group (order by l)::float as median,
             percentile_cont(0.75) within group (order by l)::float as p75,
             percentile_cont(0.9) within group (order by l)::float as p90,
             max(l)::int as max,
             avg(l)::float as mean,
             (count(*) filter (where l < 200))::float / nullif(count(*), 0) as under200,
             coalesce(sum(l), 0)::bigint::float as total_chars
      from s`;

    const relations = await sql<{ name: string; kind: string; bytes: number }[]>`
      select 'jobs' as name, 'table (total, with indexes and TOAST)' as kind,
             pg_total_relation_size('jobs')::bigint::float as bytes
      union all
      select 'chunks', 'table (total, with indexes and TOAST)', pg_total_relation_size('chunks')::bigint::float
      union all
      select 'chunks (heap + TOAST, no indexes)', 'table', pg_table_size('chunks')::bigint::float
      union all
      select i.relname, 'index on chunks', pg_relation_size(i.oid)::bigint::float
      from pg_index x join pg_class i on i.oid = x.indexrelid
      where x.indrelid = 'chunks'::regclass
      union all
      select i.relname, 'index on jobs', pg_relation_size(i.oid)::bigint::float
      from pg_index x join pg_class i on i.oid = x.indexrelid
      where x.indrelid = 'jobs'::regclass
      order by 2, 3 desc`;

    const per1k = (bytes: number) => (c.jobs > 0 ? (bytes / c.jobs) * 1000 : 0);
    console.log(`vectors present: ${c.embedded} of ${c.chunks} chunks (sizes below are text-side only when 0)`);
    console.log(`jobs ${fmt(c.jobs)} at ${c.companies_with_jobs} companies; chunks ${fmt(c.chunks)}`);
    console.log(
      `distinct dedupe_key: ${fmt(c.distinct_dedupe)} of ${fmt(c.jobs)} jobs ` +
        `(${fmt((c.distinct_dedupe / Math.max(1, c.jobs)) * 100)}%)`,
    );
    if (perJob) {
      console.log(
        `chunks per job: mean ${fmt(perJob.mean)}, median ${fmt(perJob.median)}, p90 ${fmt(perJob.p90)}, max ${perJob.max}`,
      );
    }
    if (size) {
      console.log(
        `chunk text chars: min ${size.min}, p10 ${fmt(size.p10)}, p25 ${fmt(size.p25)}, median ${fmt(size.median)}, ` +
          `p75 ${fmt(size.p75)}, p90 ${fmt(size.p90)}, max ${size.max}, mean ${fmt(size.mean)}; ` +
          `under 200 chars: ${fmt(size.under200 * 100)}%; total ${fmt(size.total_chars)} chars`,
      );
    }
    console.log("");
    console.log("| Relation | Kind | Bytes | MB | Bytes per 1,000 jobs | MB per 1,000 jobs |");
    console.log("|---|---|---|---|---|---|");
    for (const r of relations) {
      console.log(
        `| ${r.name} | ${r.kind} | ${fmt(r.bytes)} | ${fmt(r.bytes / 1_048_576)} | ${fmt(per1k(r.bytes))} | ${fmt(per1k(r.bytes) / 1_048_576)} |`,
      );
    }
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
