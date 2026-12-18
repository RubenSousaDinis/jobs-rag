// `pnpm toast:bench [--cold]`: how much of the chunks TOAST relation one search reads (PR 1f, #68).
//
// On the server every chunks index and the heap were in shared buffers and new queries still stalled
// for seconds; the TOAST relation (676 MB) was not. This prints, for the table at search_path
// (default "scale, public", the stand-in from `pnpm scale:standin`; TOAST_BENCH_PATH overrides):
//   1. the layout: which columns sit out of line in TOAST, on a sample of rows, and the sizes of the
//      heap, TOAST and indexes (the hot set the 2 GB of shared buffers must hold);
//   2. per search, for the vector side and the text side: execution time, the plan's buffers, and
//      the TOAST relation's blocks touched (pg_statio_all_tables, before and after);
//   3. the same for whole searches (PR 5j, 1g), and the hot set's size.
// --cold evicts only the TOAST relation and its index from shared buffers (and drops the OS cache)
// before each statement, as on the server: heap and indexes stay warm.
//
// Query vectors are synthetic: the normalised mean of two stored chunk vectors. No key, no API call.
// Read-only apart from pg_buffercache in the stand-in schema.

import { execFileSync } from "node:child_process";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { parseSearchRequest } from "../src/lib/rag/filters";
import { explainTextSide, explainVectorSide, search } from "../src/lib/rag/search";
import { voyageAnswer } from "../src/lib/rag/test-support/corpus";

const TEXT_QUERIES = ["backend engineer payments", "backend python api payments cloud", "product manager", "typescript react"];
const VECTOR_PAIRS = 4;

function dropOsCache(): void {
  const image = execFileSync("docker", ["inspect", process.env.TOAST_BENCH_CONTAINER ?? "jobs-rag-db-1", "--format", "{{.Config.Image}}"], { encoding: "utf8" }).trim();
  execFileSync("docker", ["run", "--rm", "--privileged", "--entrypoint", "sh", image, "-c", "sync; echo 3 > /proc/sys/vm/drop_caches"]);
}

const execTime = (plan: string[]) => Number(/Execution Time: ([\d.]+) ms/.exec(plan.join("\n"))?.[1] ?? NaN);
const topBuffers = (plan: string[]) => plan.find((l) => l.trim().startsWith("Buffers:"))?.trim() ?? "";

async function main(): Promise<void> {
  const cold = process.argv.includes("--cold");
  const path = process.env.TOAST_BENCH_PATH ?? "scale, public";
  const schema = path.split(",")[0]!.trim();
  const handle = connect(resolveDatabaseUrl(process.env), { max: 1, searchPath: path });
  const { sql } = handle;
  try {
    const [rel] = await sql<{ toast: string; storage: string }[]>`
      select t.reltoastrelid::regclass::text as toast,
             (select string_agg(attname || '=' || attstorage::text, ' ' order by attnum) from pg_attribute
              where attrelid = 'chunks'::regclass and attname in ('heading', 'text', 'embedding', 'tsv')) as storage
      from pg_class t where t.oid = 'chunks'::regclass`;
    console.log(`${schema}.chunks storage: ${rel?.storage} · toast ${rel?.toast}`);
    const [layout] = await sql<Record<string, string>[]>`
      select count(*) as rows,
             round(100.0 * count(*) filter (where pg_column_toast_chunk_id(embedding) is not null) / count(*), 1) as emb_out,
             round(100.0 * count(*) filter (where pg_column_toast_chunk_id(tsv) is not null) / count(*), 1) as tsv_out,
             round(100.0 * count(*) filter (where pg_column_toast_chunk_id(text) is not null) / count(*), 1) as text_out,
             round(100.0 * count(*) filter (where pg_column_compression(tsv) is not null) / count(*), 1) as tsv_compressed,
             round(100.0 * count(*) filter (where pg_column_compression(text) is not null) / count(*), 1) as text_compressed
      from chunks tablesample system (2) repeatable (1)`;
    console.log(`sample of ${layout?.rows} rows, % out of line: embedding ${layout?.emb_out}, tsv ${layout?.tsv_out}, text ${layout?.text_out} · % compressed: tsv ${layout?.tsv_compressed}, text ${layout?.text_compressed}`);
    const sizes = await sql<{ name: string; mb: number }[]>`
      select c.relname as name, round(pg_relation_size(c.oid) / 1048576.0) as mb from pg_class c
      where c.oid in (select 'chunks'::regclass union all select reltoastrelid from pg_class where oid = 'chunks'::regclass
                      union all select indexrelid from pg_index where indrelid = 'chunks'::regclass)
      order by 2 desc`;
    console.log(`sizes (MB): ${sizes.map((s) => `${s.name} ${s.mb}`).join(" · ")}`);
    // The hot set the server must keep in shared buffers: everything a search reads except TOAST.
    const [hot] = await sql<{ mb: number }[]>`
      select round((pg_relation_size('chunks') + pg_indexes_size('chunks') + pg_total_relation_size('jobs')
                    + pg_total_relation_size('term_stats')) / 1048576.0) as mb`;
    console.log(`hot set (chunks heap + its indexes + jobs + term_stats, no TOAST): ${hot?.mb} MB`);

    if (cold) await sql.unsafe(`create extension if not exists pg_buffercache schema ${schema}`);
    const evictToast = async () => {
      await sql.unsafe(`
        select count(${schema}.pg_buffercache_evict(b.bufferid)) from ${schema}.pg_buffercache b
        join pg_class c on c.relfilenode = b.relfilenode
        where c.oid in (select reltoastrelid from pg_class where oid = 'chunks'::regclass
                        union all select i.indexrelid from pg_index i join pg_class t on t.reltoastrelid = i.indrelid
                        where t.oid = 'chunks'::regclass)
          and b.reldatabase = (select oid from pg_database where datname = current_database())`);
      dropOsCache();
    };
    const statio = async () => {
      await sql`select pg_stat_force_next_flush()`;
      await sql`select pg_sleep(0.05)`;
      const [s] = await sql<{ toast: number; toastRead: number; heap: number }[]>`
        select coalesce(toast_blks_read, 0) + coalesce(toast_blks_hit, 0) as toast, coalesce(toast_blks_read, 0) as "toastRead",
               heap_blks_read + heap_blks_hit as heap
        from pg_statio_all_tables where relid = 'chunks'::regclass`;
      return { toast: Number(s!.toast), toastRead: Number(s!.toastRead), heap: Number(s!.heap) };
    };
    const measure = async (label: string, run: () => Promise<string[]>) => {
      if (cold) await evictToast();
      const before = await statio();
      const plan = await run();
      const after = await statio();
      console.log(`${label}: ${execTime(plan).toFixed(1)} ms · toast blocks ${after.toast - before.toast} (read ${after.toastRead - before.toastRead}) · heap blocks ${after.heap - before.heap} · ${topBuffers(plan)}`);
    };
    // EXPLAIN ANALYZE never sends its rows, so it never detoasts the heading and text it selects.
    // The real call does, for each of the 200 rows it returns: measured separately.
    const fetched = async <T>(label: string, run: () => Promise<T>, describe: (r: T) => string = () => "") => {
      if (cold) await evictToast();
      const before = await statio();
      const t0 = performance.now();
      const result = await run();
      const ms = performance.now() - t0;
      const after = await statio();
      console.log(`${label} (whole search): ${ms.toFixed(1)} ms wall · toast blocks ${after.toast - before.toast} (read ${after.toastRead - before.toastRead}) · ${describe(result)}`);
    };

    const filters = parseSearchRequest({ query: "x" }).request.filters;
    const now = new Date();
    // Fixed rows (by id), so runs before and after the rewrite use the same vectors.
    const vectors: number[][] = [];
    for (let i = 0; i < VECTOR_PAIRS; i++) {
      const pair = await sql<{ v: string }[]>`
        select embedding::text as v from chunks where embedding is not null and id % 1000 = ${i * 7 + 3} order by id limit 2`;
      const [a, b] = pair.map((r) => JSON.parse(r.v) as number[]);
      const mean = a!.map((x, j) => x + b![j]!);
      const norm = Math.hypot(...mean);
      vectors.push(mean.map((x) => x / norm));
    }
    for (const [i, v] of vectors.entries()) await measure(`vector ${i}`, () => explainVectorSide(sql, v, filters, now, "hnsw"));
    for (const q of TEXT_QUERIES) await measure(`text "${q}"`, () => explainTextSide(sql, q, filters, now));
    // The whole search as the service runs it (PR 5j, 1g): both sides, fusion, the cards' details
    // and their text. The query vector is a stored one padded to Voyage's size (voyageAnswer), so
    // embedQuery's cut gives it back unchanged. noCache: nothing written to query_cache.
    for (const [i, q] of TEXT_QUERIES.entries()) {
      const embedder = async () => ({ embedding: voyageAnswer(vectors[i % vectors.length]!), tokens: 0 });
      await fetched(`search "${q}"`, async () => {
        const r = await search({ sql, embedder, now: () => now }, { query: q, noCache: true, vectorPath: "hnsw" });
        if (r.mode.degraded) throw new Error(`degraded: ${JSON.stringify(r.mode.degraded)}`);
        return r;
      }, (r) => `${r.jobs.length} cards, ${new Set(r.jobs.flatMap((j) => [j.bestChunk.id, ...(j.matchedChunks ?? []).map((c) => c.id)])).size} chunks shown`);
    }
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
