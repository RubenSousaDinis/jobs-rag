// `pnpm search:bench`: latency of the search, for the PR 5 evidence and lessons 04–05.
//
//   pnpm search:bench --live      the service's search (Voyage embed + vector + text + count +
//                                 details) on the database at DATABASE_URL, read-only, with stage
//                                 timings and query plans: scripts/search-bench-live.ts. PR 5l. The
//                                 only mode that calls Voyage (~1k tokens a run).
//   pnpm search:bench --closeness the "nothing close" rule's inputs (best similarity, a word in the
//                                 corpus) for real, misspelt and junk queries, on the database at
//                                 DATABASE_URL, read-only: scripts/search-bench-closeness.ts. PR 5m.
//                                 Calls Voyage once per query (26 queries, a few hundred tokens).
//   pnpm search:bench --text      text mode over the database at DATABASE_URL (default: the local
//                                 one): p50/p95 over 50 queries, and EXPLAIN ANALYZE of one filtered
//                                 text query. Read-only: no embedder, so nothing is cached or written.
//   pnpm search:bench --scratch   the vector side at scale, with STAND-IN vectors: copies the local
//                                 database's companies, jobs, chunks and term_stats into a new scratch
//                                 database, gives every chunk a seeded random vector, builds the HNSW
//                                 index, measures both vector paths, and drops the scratch database
//                                 (--keep leaves it). The source database is only read. Dev only:
//                                 its stand-in vectors live in test-support, which the image lacks.
//   pnpm search:bench --help      prints the usage and exits: no database, no Voyage. PR 5o (#161).
//
// Stand-in vectors have no meaning and no structure (uniform random directions are the hardest case
// for HNSW), so the vector numbers say what the plans cost, not how well anything ranks. Every one is
// printed with the label "stand-in vectors". No Voyage call in either mode.

import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import postgres, { type Sql } from "postgres";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { runMigrations } from "../src/lib/db/migrate";
import { andFilters, parseSearchRequest, type Filters, type SearchRequestInput } from "../src/lib/rag/filters";
import type { QueryEmbedder } from "../src/lib/rag/query-cache";
import { countCandidates, explainTextSide, explainVectorSide, search, SEARCH_DEPTH, vectorSide } from "../src/lib/rag/search";
import { queryEmbedderFromEnv } from "../src/lib/search/embedder";
import { errorKind } from "../src/lib/search/error-kind";
import { runClosenessBench } from "./search-bench-closeness";
import { openBenchConnection, pct, runLiveBench } from "./search-bench-live";
import { BENCH_QUERIES } from "./search-bench-queries";

const summary = (xs: number[]) => `p50 ${pct(xs, 0.5).toFixed(1)} ms · p95 ${pct(xs, 0.95).toFixed(1)} ms · max ${Math.max(...xs).toFixed(1)} ms (n=${xs.length})`;
const filtersOf = (f: NonNullable<SearchRequestInput["filters"]>): Filters => parseSearchRequest({ query: "x", filters: f }).request.filters;

async function timeIt<T>(fn: () => Promise<T>): Promise<[T, number]> {
  const t0 = performance.now();
  const out = await fn();
  return [out, performance.now() - t0];
}

async function textBench(sql: Sql): Promise<void> {
  const [db] = await sql<{ name: string; chunks: number; jobs: number }[]>`
    select current_database() as name, (select count(*) from chunks)::int as chunks, (select count(*) from jobs)::int as jobs`;
  console.log(`## text mode on ${db?.name}: ${db?.jobs} jobs, ${db?.chunks} chunks`);
  // A warm-up pass first: the first query of a fresh connection pays for catalog lookups and a
  // cold buffer cache, which a long-running server pays once.
  for (const b of BENCH_QUERIES) await search({ sql, embedder: null }, { ...b, mode: "text", noCache: true });
  const total: number[] = [];
  const text: number[] = [];
  let empty = 0;
  for (const b of BENCH_QUERIES) {
    const r = await search({ sql, embedder: null }, { ...b, mode: "text", noCache: true });
    total.push(r.timings.total ?? NaN);
    text.push(r.timings.text ?? 0);
    if (r.jobs.length === 0) empty++;
  }
  console.log(`search() total, text mode: ${summary(total)}`);
  console.log(`text side alone:            ${summary(text)}`);
  console.log(`queries with 0 results: ${empty} of ${BENCH_QUERIES.length}`);
  const b = BENCH_QUERIES[1];
  console.log(`\n### EXPLAIN ANALYZE, text side: "${b.query}" ${JSON.stringify(b.filters)}`);
  for (const line of await explainTextSide(sql, b.query, filtersOf(b.filters), new Date())) console.log(line);
}

/**
 * Copies the four tables the search reads from the source database into `target`, with pg_dump
 * inside the Postgres container (found by the host port it publishes: the compose project name
 * differs between worktrees).
 */
function copyTables(sourceUrl: string, target: string): void {
  const u = new URL(sourceUrl);
  const user = decodeURIComponent(u.username);
  const source = u.pathname.slice(1);
  const container = execFileSync("docker", ["ps", "--filter", `publish=${u.port || "5432"}`, "--format", "{{.Names}}"], { encoding: "utf8" })
    .trim()
    .split("\n")[0];
  if (!container) throw new Error(`no running container publishes port ${u.port}; start it with: docker compose up -d db`);
  // Names travel as positional arguments ($1–$3), not spliced into the shell string.
  execFileSync(
    "docker",
    ["exec", container, "sh", "-c", `pg_dump -U "$1" -d "$2" --data-only -t companies -t jobs -t chunks -t term_stats | psql -q -U "$1" -d "$3"`, "sh", user, source, target],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
}

async function scratchBench(keep: boolean): Promise<void> {
  // Loaded here, not at the top: test-support is not in the self-hosted image (its dockerignore
  // drops it), and a static import would stop --live from loading there at all (#161). Stand-in
  // vectors are a dev-only tool that writes fake embeddings, so they stay out of the image.
  const { fillStandInVectors, standInVector } = await import("../src/lib/rag/test-support/corpus");
  const adminUrl = resolveDatabaseUrl(process.env);
  const name = `jobsrag_scratch_pr5_${randomBytes(3).toString("hex")}`;
  const u = new URL(adminUrl);
  u.pathname = `/${name}`;
  const url = u.toString();
  const admin = postgres(adminUrl, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  console.log(`## vector side at scale, STAND-IN vectors, scratch database ${name}`);
  const handle = connect(url, { max: 4 });
  const { sql } = handle;
  try {
    await runMigrations(url);
    await sql`drop index chunks_embedding_hnsw_idx`; // rebuilt after the fill: one build beats 33k inserts
    let [, ms] = await timeIt(async () => copyTables(adminUrl, name));
    await sql`update corpus_stats set chunk_count = (select count(*) from chunks), updated_at = now() where id = 1`;
    const [n] = await sql<{ jobs: number; chunks: number }[]>`select (select count(*) from jobs)::int as jobs, (select count(*) from chunks)::int as chunks`;
    console.log(`copied ${n?.jobs} jobs, ${n?.chunks} chunks in ${(ms / 1000).toFixed(1)} s`);
    [, ms] = await timeIt(() => fillStandInVectors(sql, 2_000));
    console.log(`stand-in vectors written in ${(ms / 1000).toFixed(1)} s`);
    [, ms] = await timeIt(() =>
      sql.begin(async (tx) => {
        // Docker's default 64 MB of shared memory can't hold a parallel build's segments.
        await tx`set local max_parallel_maintenance_workers = 0`;
        await tx`set local maintenance_work_mem = '256MB'`;
        await tx`create index chunks_embedding_hnsw_idx on chunks using hnsw (embedding halfvec_cosine_ops)`;
      }),
    );
    console.log(`HNSW index built in ${(ms / 1000).toFixed(1)} s (m 16, ef_construction 64, the defaults)`);
    // VACUUM, not just ANALYZE: it also flushes the GIN indexes' pending lists, which a bulk copy
    // fills; a settled production table has them flushed by autovacuum.
    await sql`vacuum analyze`;
    const [size] = await sql<{ s: string }[]>`select pg_size_pretty(pg_relation_size('chunks_embedding_hnsw_idx')) as s`;
    console.log(`index size: ${size?.s}`);

    const now = new Date();
    const queries = Array.from({ length: 50 }, (_, i) => standInVector(1_000_000 + i));
    const cases: [string, NonNullable<SearchRequestInput["filters"]>][] = [
      ["selective: remote, EU, salary ≥ €120k", { workplace: ["remote"], regions: ["EU"], salaryMinEur: 120_000 }],
      ["broad: function engineering", { functions: ["engineering"] }],
      ["none", {}],
    ];
    for (const [label, raw] of cases) {
      const f = filtersOf(raw);
      const [candidates, countMs] = await timeIt(() => countCandidates(sql, f, now));
      const [exactAll] = await sql<{ n: number }[]>`select count(*)::int as n from chunks c where c.embedding is not null ${andFilters(sql, f, "c", "chunks", now)}`;
      console.log(`\n### filter ${label}: ${exactAll?.n} chunks pass; bounded count says ${candidates} (${countMs.toFixed(1)} ms)`);
      for (const v of queries.slice(0, 5)) await vectorSide(sql, v, f, now, "exact"); // warm-up
      const times: Record<"hnsw" | "exact", number[]> = { hnsw: [], exact: [] };
      let overlap = 0;
      let shortHnsw = 0;
      for (const v of queries) {
        const [exact, te] = await timeIt(() => vectorSide(sql, v, f, now, "exact"));
        const [hnsw, th] = await timeIt(() => vectorSide(sql, v, f, now, "hnsw"));
        times.exact.push(te);
        times.hnsw.push(th);
        const ids = new Set(exact.map((h) => h.id));
        overlap += hnsw.filter((h) => ids.has(h.id)).length / Math.max(1, exact.length);
        if (hnsw.length < Math.min(SEARCH_DEPTH, exactAll?.n ?? 0)) shortHnsw++;
      }
      console.log(`exact scan (stand-in vectors): ${summary(times.exact)}`);
      console.log(`HNSW + strict_order (stand-in vectors): ${summary(times.hnsw)}`);
      console.log(`HNSW's top ${SEARCH_DEPTH} vs exact: ${((overlap / queries.length) * 100).toFixed(1)}% of rows shared; queries where HNSW returned fewer than ${SEARCH_DEPTH}: ${shortHnsw}`);
      if (label !== "none") {
        for (const path of ["exact", "hnsw"] as const) {
          console.log(`\n#### EXPLAIN ANALYZE, ${path}, filter ${label} (stand-in vectors)`);
          for (const line of await explainVectorSide(sql, queries[0]!, f, now, path)) console.log(line);
        }
      }
    }

    // HNSW forced on the selective filter, with pgvector's scan cap (hnsw.max_scan_tuples, default
    // 20,000) raised: does strict_order then return every row, and what does it cost?
    {
      const f = filtersOf(cases[0]![1]);
      const [all] = await sql<{ n: number }[]>`select count(*)::int as n from chunks c where c.embedding is not null ${andFilters(sql, f, "c", "chunks", now)}`;
      const want = Math.min(SEARCH_DEPTH, all?.n ?? 0);
      console.log(`\n### HNSW forced on the selective filter, by hnsw.max_scan_tuples and hnsw.scan_mem_multiplier (stand-in vectors; ${want} rows wanted)`);
      for (const [cap, mult] of [[20_000, 1], [100_000, 1], [20_000, 4], [100_000, 4], [100_000, 16]] as const) {
        const times: number[] = [];
        let short = 0;
        let rows = 0;
        for (const v of queries) {
          const lit = `[${v.join(",")}]`;
          const [r, t] = await timeIt(() =>
            sql.begin(async (tx) => {
              await tx`select set_config('hnsw.iterative_scan', 'strict_order', true), set_config('hnsw.ef_search', '200', true),
                              set_config('enable_sort', 'off', true), set_config('hnsw.max_scan_tuples', ${String(cap)}, true),
                              set_config('hnsw.scan_mem_multiplier', ${String(mult)}, true), set_config('plan_cache_mode', 'force_custom_plan', true)`;
              return tx`select c.id from chunks c where c.embedding is not null ${andFilters(sql, f, "c", "chunks", now)}
                        order by c.embedding <=> ${lit}::halfvec limit ${SEARCH_DEPTH}`;
            }),
          );
          times.push(t);
          rows += r.length;
          if (r.length < want) short++;
        }
        console.log(`max_scan_tuples ${cap}, scan_mem_multiplier ${mult}: ${summary(times)}; mean rows ${(rows / queries.length).toFixed(0)}; short of ${want}: ${short} of ${queries.length}`);
      }
    }

    // Company lives on `jobs`: filters.ts resolves it to job ids once; measured here against a
    // denormalised company_slug column, added to this scratch copy only. Employment type is a real
    // column on chunks since migration 0006 (PR 5t), which the scratch database already has, so its
    // rows below compare filters.ts's SQL with the same column written by hand.
    console.log(`\n### employment type and company: as filters.ts writes them vs a denormalised column (stand-in vectors)`);
    await sql`alter table chunks add column company_slug text`;
    await sql`update chunks c set company_slug = j.company_slug from jobs j where j.id = c.job_id`;
    await sql`create index on chunks (company_slug)`; // the migration would add one too
    await sql`vacuum analyze chunks`;
    const [big] = await sql<{ slug: string }[]>`select company_slug as slug from jobs group by 1 order by count(*) desc limit 1`;
    const variants: [string, NonNullable<SearchRequestInput["filters"]>, "hnsw" | "exact", ReturnType<typeof sql>][] = [
      [
        "engineering + FullTime, HNSW",
        { functions: ["engineering"], employmentTypes: ["FullTime"] },
        "hnsw",
        sql`c.function = 'engineering' and c.employment_type = 'FullTime'`,
      ],
      [
        "engineering + Contract, HNSW (forced)",
        { functions: ["engineering"], employmentTypes: ["Contract"] },
        "hnsw",
        sql`c.function = 'engineering' and c.employment_type = 'Contract'`,
      ],
      [
        "engineering + Contract, exact (what auto picks: few candidates)",
        { functions: ["engineering"], employmentTypes: ["Contract"] },
        "exact",
        sql`c.function = 'engineering' and c.employment_type = 'Contract'`,
      ],
      ["largest company, exact", { companies: [big!.slug] }, "exact", sql`c.company_slug = ${big!.slug}`],
      ["largest company + engineering, exact", { companies: [big!.slug], functions: ["engineering"] }, "exact", sql`c.company_slug = ${big!.slug} and c.function = 'engineering'`],
    ];
    for (const [label, raw, path, column] of variants) {
      const f = filtersOf(raw);
      const sub: number[] = [];
      const col: number[] = [];
      for (const v of queries) {
        const lit = `[${v.join(",")}]`;
        sub.push((await timeIt(() => vectorSide(sql, v, f, now, path)))[1]);
        col.push(
          (
            await timeIt(() =>
              sql.begin(async (tx) => {
                await tx`select set_config('plan_cache_mode', 'force_custom_plan', true)`;
                if (path === "hnsw") {
                  // The same settings as search.ts' HNSW path, caps included, so only the filter differs.
                  await tx`select set_config('hnsw.iterative_scan', 'strict_order', true), set_config('hnsw.ef_search', '200', true),
                                  set_config('hnsw.max_scan_tuples', '100000', true), set_config('hnsw.scan_mem_multiplier', '4', true),
                                  set_config('enable_sort', 'off', true)`;
                } else await tx`select set_config('enable_indexscan', 'off', true)`;
                return tx`select c.id, c.job_id, c.heading, c.text from chunks c where c.embedding is not null and ${column}
                          order by c.embedding <=> ${lit}::halfvec limit 200`;
              }),
            )
          )[1],
        );
      }
      console.log(`${label}: filters.ts ${summary(sub)}`);
      console.log(`${label}: column     ${summary(col)}`);
    }

    // End to end: search() in hybrid mode with a fake embedder (no network, noCache).
    console.log(`\n### search() end to end, hybrid, fake embedder (stand-in vectors)`);
    let i = 0;
    const fake: QueryEmbedder = async () => ({ embedding: queries[i++ % queries.length]!, tokens: 0 });
    for (const [label, raw] of cases) {
      const totals: number[] = [];
      const paths = new Set<string>();
      for (const b of BENCH_QUERIES) {
        const r = await search({ sql, embedder: fake }, { query: b.query, filters: raw, noCache: true });
        totals.push(r.timings.total ?? NaN);
        paths.add(String(r.vector.path));
      }
      console.log(`filter ${label}: ${summary(totals)}; vector path ${[...paths].join("/")}`);
    }
  } finally {
    await handle.close();
    if (keep) console.log(`\nkept ${name}; drop it with: drop database ${name}`);
    else {
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      console.log(`\ndropped ${name}`);
    }
    await admin.end({ timeout: 5 });
  }
}

async function liveBench(which: "live" | "closeness"): Promise<void> {
  const handle = openBenchConnection(resolveDatabaseUrl(process.env));
  try {
    const deps = { sql: handle.sql, embedder: queryEmbedderFromEnv(process.env), log: (line: string) => console.log(line) };
    await (which === "live" ? runLiveBench(deps) : runClosenessBench(deps));
  } catch (err) {
    // The kind only: a connection error's message names the host, a Postgres one can quote the query.
    console.error(`live bench failed: ${errorKind(err)}`);
    process.exitCode = 1;
  } finally {
    await handle.close();
  }
}

const USAGE = "usage: pnpm search:bench (--live | --closeness | --text | --scratch [--keep] | --help)";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  // No database and no Voyage: proves the script loads, e.g. inside the service image (#161).
  if (args.includes("--help")) return void console.log(USAGE);
  if (args.includes("--live")) return liveBench("live");
  if (args.includes("--closeness")) return liveBench("closeness");
  if (args.includes("--scratch")) return scratchBench(args.includes("--keep"));
  if (!args.includes("--text")) throw new Error(USAGE);
  const handle = connect(resolveDatabaseUrl(process.env), { max: 4 });
  try {
    await textBench(handle.sql);
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
