// `pnpm text:cv-bench [--set cv|plain] [--plans out.txt]`: where the text side's time goes, per
// query, on the full-size stand-in (`pnpm scale:standin`, schema `scale`). PR 5k, issue #121.
//
// The deployed corpus lives on a spinning disk (~10 ms a random read) with the heap and the GIN
// index prewarmed in shared buffers and TOAST cached only by the OS, best effort. This laptop's SSD
// hides those reads, so the script reports reads and round trips, not just milliseconds:
//   probes   the tierSize EXPLAINs candidatePlan runs (count, and their time warm)
//   main     the ranked statement: warm execution time, rows, the plan's slices, and whether
//            textSide's reread fallback fires (fewer rows than it needs from a sliced plan)
//   reads    blocks read from outside shared buffers per relation (heap, indexes, TOAST), from
//            pg_statio, for one textSide() call in two states:
//              cold  every page of `scale` evicted and the OS cache dropped;
//              srv   the same, then the heap and indexes read back into the OS cache, TOAST not:
//                    what is left to read is what the server reads from disk.
//   srv est  warm textSide() time + TOAST reads in the `srv` state × 10 ms. GIN and heap reads are
//            taken as cached, as on the server (shared_buffers 2 GB, prewarmed at boot), but still
//            counted: heap pages touched is the number to watch if the heap ever outgrows them.
//
// Every textSide() of one run shares one connection, as a pooled service connection does, so a
// statement's plan cache goes generic as it would in the service (PR 5k): run a query alone with
// `--only A1,B2` and its numbers can differ from a full run's. Rows measured while another backend
// was active or autovacuum ran are marked `(noisy)`: pg_statio counts every backend's reads.
//
// Options: --set cv|plain · --only id,id · --plans out.txt (EXPLAIN per query) · --filters '{…}'
// (the CV set with a visitor's filters, as a match runs it) · --schema name (a copy of the stand-in
// built another way) · --ids out.json (no timing: each query's hits after six runs, to diff builds).
// Build the stand-in with `pnpm scale:standin` first; it has the deployed row layout (0003/0004).
//
// Local only: it drops the Docker VM's page cache. Text only: no key, no API call, and it writes
// nothing outside schema `scale` (the pg_buffercache extension, created there).

import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { hasFilters, parseSearchRequest } from "../src/lib/rag/filters";
import {
  TEXT_CANDIDATES,
  SEARCH_DEPTH,
  candidateTiers,
  countJobs,
  explainTextTerms,
  planTiers,
  queryTerms,
  textSide,
  tierSize,
  type TextOptions,
} from "../src/lib/rag/search";
import { CV_BENCH_QUERIES } from "./search-bench-cv-queries";
import { BENCH_QUERIES } from "./search-bench-queries";

const SERVER_READ_MS = 10;
// `--schema` benches a copy of the stand-in built another way (e.g. a storage experiment); the
// copy's chunks shadow scale's, and term_stats / corpus_stats still come from scale.
const SCHEMA = process.argv.includes("--schema") ? process.argv[process.argv.indexOf("--schema") + 1]! : "scale";
const CHUNKS = `${SCHEMA}.chunks`;
const argAfter = (flag: string) => (process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : undefined);

function dropOsCache(): void {
  const image = execFileSync("docker", ["inspect", "jobs-rag-db-1", "--format", "{{.Config.Image}}"], { encoding: "utf8" }).trim();
  execFileSync("docker", ["run", "--rm", "--privileged", "--entrypoint", "sh", image, "-c", "sync; echo 3 > /proc/sys/vm/drop_caches"]);
}

type Sql = ReturnType<typeof connect>["sql"];
interface Io {
  heap: number;
  idx: number;
  toast: number;
}

async function statio(sql: Sql): Promise<Io> {
  // Pending counters reach the shared stats when the backend goes idle; force it, then read afresh.
  await sql`select pg_stat_force_next_flush()`;
  await sql`select 1`;
  await sql`select pg_stat_clear_snapshot()`;
  const [r] = await sql<{ heap: string; idx: string; toast: string }[]>`
    select coalesce(heap_blks_read, 0) as heap, coalesce(idx_blks_read, 0) as idx,
           coalesce(toast_blks_read, 0) + coalesce(tidx_blks_read, 0) as toast
    from pg_statio_all_tables where relid = ${CHUNKS}::regclass`;
  return { heap: Number(r!.heap), idx: Number(r!.idx), toast: Number(r!.toast) };
}

async function evict(sql: Sql): Promise<void> {
  await sql`
    select count(scale.pg_buffercache_evict(b.bufferid)) from scale.pg_buffercache b
    join pg_class c on c.relfilenode = b.relfilenode
    join pg_namespace s on s.oid = c.relnamespace
    where s.nspname in (${SCHEMA}, 'pg_toast') and b.reldatabase = (select oid from pg_database where datname = current_database())`;
  dropOsCache();
}

/** server-like: heap and every index of scale.chunks back in the OS cache; TOAST left on disk. */
async function serverState(sql: Sql): Promise<void> {
  await evict(sql);
  await sql`select pg_prewarm(c.oid, 'read') from pg_class c
            where c.oid = ${CHUNKS}::regclass
               or c.oid in (select indexrelid from pg_index where indrelid = ${CHUNKS}::regclass)`;
}

/**
 * pg_statio counts every backend's reads, so another query or an autovacuum pass on the stand-in
 * during a measurement lands in its numbers (seen: one run charged 77k heap reads to a query that
 * reads 1.8k alone). Rows measured while anything else ran are marked `noisy`.
 */
async function othersBusy(sql: Sql): Promise<boolean> {
  const [r] = await sql<{ n: number }[]>`
    select count(*)::int as n from pg_stat_activity
    where pid <> pg_backend_pid() and (state = 'active' or backend_type = 'autovacuum worker')
      and backend_type in ('client backend', 'autovacuum worker', 'parallel worker')`;
  return (r?.n ?? 0) > 0;
}

async function timedTextSide(sql: Sql, terms: Parameters<typeof textSide>[1], filters: Parameters<typeof textSide>[2], now: Date, opts: TextOptions) {
  const busyBefore = await othersBusy(sql);
  const before = await statio(sql);
  const t0 = performance.now();
  const hits = await textSide(sql, terms, filters, now, opts);
  const ms = performance.now() - t0;
  const after = await statio(sql);
  const noisy = busyBefore || (await othersBusy(sql));
  return { ms, noisy, hits: hits.length, io: { heap: after.heap - before.heap, idx: after.idx - before.idx, toast: after.toast - before.toast } };
}

async function main(): Promise<void> {
  const set = argAfter("--set") ?? "cv";
  const plansPath = argAfter("--plans");
  const only = argAfter("--only")?.split(",");
  // --filters '{"location": …}': the CV set as a match runs it, with a visitor's filters.
  const cvFilters = JSON.parse(argAfter("--filters") ?? "{}") as Record<string, unknown>;
  const all =
    set === "cv"
      ? CV_BENCH_QUERIES.map((q) => ({ id: q.id, query: q.query, filters: cvFilters }))
      : BENCH_QUERIES.map((q, i) => ({ id: `P${String(i + 1).padStart(2, "0")}`, query: q.query, filters: q.filters }));
  const queries = only ? all.filter((q) => only.includes(q.id)) : all;
  const handle = connect(resolveDatabaseUrl(process.env), { max: 1, searchPath: SCHEMA === "scale" ? "scale, public" : `${SCHEMA}, scale, public` });
  const { sql } = handle;
  const plans: string[] = [];
  // --ids out.json: no timing; each query's text hits after six runs on this one connection (a
  // pooled service connection's sixth run may use a generic plan), to diff two builds' results.
  const idsPath = argAfter("--ids");
  const ids: Record<string, number[]> = {};
  try {
    await sql`create extension if not exists pg_buffercache schema scale`;
    await sql`create extension if not exists pg_prewarm`;
    const now = new Date("2026-12-14T00:00:00Z");
    console.log("| id | kept | probes | probe ms | plan (tier:slice) | main warm ms | rows | fallback | wall warm ms | cold reads h/i/t | cold ms | server reads h/i/t | server ms | server est ms |");
    console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
    for (const q of queries) {
      const { request } = parseSearchRequest({ query: q.query, filters: q.filters });
      const f = request.filters;
      const counted = hasFilters(f) ? await countJobs(sql, f, now) : null;
      const opts: TextOptions = counted && counted.total > 0 ? { passFraction: counted.passing / counted.total } : {};
      const terms = (await queryTerms(sql, request.query)).kept;
      if (idsPath) {
        for (let i = 0; i < 6; i++) ids[q.id] = (await textSide(sql, terms, f, now, opts)).map((h) => h.id);
        continue;
      }

      // The probes as candidatePlan runs them (same loop), each timed warm.
      const tiers = candidateTiers(terms);
      const probes: number[] = [];
      const sizes: number[] = [];
      await sql.begin(async (tx) => {
        let expected = 0;
        for (const tier of tiers) {
          const t0 = performance.now();
          const size = await tierSize(tx as unknown as Sql, tier);
          probes.push(performance.now() - t0);
          if (size === null) break;
          sizes.push(size);
          expected += size * (opts.passFraction ?? 1);
          if (expected > TEXT_CANDIDATES) break;
        }
      });
      const plan = planTiers(tiers.slice(0, sizes.length), sizes, TEXT_CANDIDATES, opts.passFraction ?? 1);

      // Cold and server-like first, then warm (three runs, the median).
      await evict(sql);
      const cold = await timedTextSide(sql, terms, f, now, opts);
      await serverState(sql);
      const srv = await timedTextSide(sql, terms, f, now, opts);
      const warmRuns = [0, 1, 2].map(() => 0);
      let noisy = cold.noisy || srv.noisy;
      for (let i = 0; i < 3; i++) {
        const run = await timedTextSide(sql, terms, f, now, opts);
        warmRuns[i] = run.ms;
        noisy ||= run.noisy;
      }
      warmRuns.sort((a, b) => a - b);
      const explain = await explainTextTerms(sql, terms, f, now, opts);
      const mainMs = Number(/Execution Time: ([\d.]+) ms/.exec(explain.join("\n"))?.[1] ?? NaN);
      const rows = Number(/actual time=[\d.]+\.\.[\d.]+ rows=(\d+)/.exec(explain[0] ?? "")?.[1] ?? NaN);
      const fallback = rows < Math.min(SEARCH_DEPTH, TEXT_CANDIDATES / 2) && plan.some((p) => p.slice < 1);
      const est = warmRuns[1]! + srv.io.toast * SERVER_READ_MS;
      const planText = plan.map((p) => `${tiers.indexOf(p.tsquery)}:${p.slice === 1 ? "1" : p.slice.toFixed(3)}`).join(" ");
      console.log(
        `| ${q.id}${noisy ? " (noisy)" : ""} | ${terms.length} | ${probes.length} | ${probes.reduce((a, b) => a + b, 0).toFixed(0)} | ${planText} | ${mainMs.toFixed(0)} | ${rows} | ${fallback ? "yes" : "no"} | ${warmRuns[1]!.toFixed(0)} | ${cold.io.heap}/${cold.io.idx}/${cold.io.toast} | ${cold.ms.toFixed(0)} | ${srv.io.heap}/${srv.io.idx}/${srv.io.toast} | ${srv.ms.toFixed(0)} | ${est.toFixed(0)} |`,
      );
      plans.push(`## ${q.id} "${q.query}" sizes=${sizes.join(",")}`, ...explain, "");
    }
  } finally {
    await handle.close();
  }
  if (plansPath) writeFileSync(plansPath, plans.join("\n"));
  if (idsPath) writeFileSync(idsPath, JSON.stringify(ids));
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
