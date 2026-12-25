// What the text side reads while a vacuum is halfway through moving new rows into the word index (PR 5ad, #69).
//
//   pnpm tsx scripts/half-moved-index.ts states       the test's query, before, during and after the move
//   pnpm tsx scripts/half-moved-index.ts autovacuum   the same with nothing slowed down: Postgres' own worker (up to 3 min)
//   pnpm tsx scripts/half-moved-index.ts exact        only part of the rows new: the state that reads 911
//   pnpm tsx scripts/half-moved-index.ts full [312]   150 queries, without and with filters, on the fixture copied to production's size (~20 min, 1 GB)
//
// Each run makes its own database next to the one in DATABASE_URL and drops it. No key, no API call.

import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import type { Sql } from "postgres";
import { connect } from "../src/lib/db/client";
import { createTestDatabase, type TestDatabase } from "../src/lib/db/test-support/db";
import { parseSearchRequest, type Filters, type SearchRequestInput } from "../src/lib/rag/filters";
import { candidateTiers, countJobs, explainTextTerms, planTiers, SEARCH_DEPTH, TEXT_CANDIDATES, textOptionsOf, tierSize, type TextOptions, type TextTerm } from "../src/lib/rag/search";
import { loadFixtureCorpus } from "../src/lib/rag/test-support/corpus";
import { CORPUS_DATE } from "./corpus/generate";

const filters = parseSearchRequest({ query: "x" }).request.filters;
const now = new Date(CORPUS_DATE);
// The query and cap of search.test.ts, "reads at most `candidates` chunks from the heap".
const TERMS: TextTerm[] = [{ word: "engin", df: 0.05 }, { word: "python", df: 0.02 }, { word: "kubernet", df: 0.005 }];
const CAP = 60;
/** For `full`: a narrow filter and two medium ones. */
const FILTERS: NonNullable<SearchRequestInput["filters"]>[] = [
  { functions: ["engineering"], seniority: ["senior"], workplace: ["remote"] },
  { countries: ["PT"] },
  { workplace: ["remote"] },
];

const sizesOf = (sql: Sql, terms: readonly TextTerm[]) =>
  sql.begin(async (tx) => {
    const out: number[] = [];
    for (const tier of candidateTiers(terms)) out.push((await tierSize(tx as unknown as Sql, tier)) ?? NaN);
    return out;
  });

/** Chunks read from the table, entries read from the job-id index, and how the slice was applied. */
async function read(sql: Sql, terms: readonly TextTerm[], cap: number, f: Filters = filters, opts: TextOptions = {}) {
  const plan = await explainTextTerms(sql, terms, f, now, { ...opts, candidates: cap });
  const rows = (l: string) => Number(/actual time=\S+ rows=(\d+)/.exec(l)?.[1] ?? 0);
  let heap = 0;
  let jobIndex = 0;
  plan.forEach((line, i) => {
    if (/Bitmap Index Scan on chunks_job_id_/.test(line)) jobIndex += rows(line);
    if (!/(Bitmap Heap|Seq) Scan on chunks/.test(line)) return;
    heap += rows(line);
    for (let j = i + 1; j < plan.length && !plan[j]!.includes("->"); j++) {
      heap += Number(/Rows Removed by (?:Filter|Index Recheck): (\d+)/.exec(plan[j]!)?.[1] ?? 0);
    }
  });
  // The sliced tier is the last scan of the table: which indexes found its rows. Any other condition
  // (words, job ids, filters) was checked on rows already read.
  const scans = plan.flatMap((l, i) => (/(Bitmap Heap|Seq) Scan on chunks/.test(l) ? [i] : []));
  const last = plan.slice(scans.at(-1) ?? 0);
  const sliced = last.some((l) => /job_id </.test(l));
  const used = new Set(last.flatMap((l) => /Bitmap Index Scan on (\w+)/.exec(l)?.[1] ?? []));
  const names = [...used].map((n) => (/tsv/.test(n) ? "words" : /job_id/.test(n) ? "job id" : n.replace(/^chunks_|_idx\d*$/g, ""))).sort();
  const how = `${sliced ? "slice" : "no slice"}, read through: ${names.join(" + ") || "no index"}`;
  return { plan, heap, jobIndex, how };
}

/**
 * Leaves the index half moved: starts a vacuum slowed to a crawl and cancels it once `terms`' tier
 * `tier` counts at least `size` entries. The crawl's rows must still be in the pending list.
 */
export async function freezeHalfMoved(sql: Sql, url: string, at: { terms?: readonly TextTerm[]; tier: number; size: number; table?: string; searchPath?: string }): Promise<void> {
  const { terms = TERMS, tier, size, table = "public.chunks", searchPath } = at;
  await sql.unsafe(`alter table ${table} set (autovacuum_enabled = false)`);
  const own = connect(url, { max: 1, searchPath });
  try {
    await own.sql`select set_config('vacuum_cost_delay', '1', false), set_config('vacuum_cost_limit', '1', false)`;
    const [backend] = await own.sql<{ pid: number }[]>`select pg_backend_pid() as pid`;
    let running = true;
    const vacuum = own.sql.unsafe(`vacuum (index_cleanup on) ${table}`).then(() => (running = false), () => (running = false));
    let reached = false;
    while (running && !reached) reached = (await sizesOf(sql, terms))[tier]! >= size;
    if (running) await sql`select pg_cancel_backend(${backend!.pid})`;
    await vacuum;
    if (!reached) throw new Error("the vacuum finished before the state was seen (an autovacuum may have come first): run it again");
  } finally {
    await own.close();
  }
}

async function report(sql: Sql, label: string, full = false) {
  const sizes = await sizesOf(sql, TERMS);
  const live: number[] = [];
  for (const t of candidateTiers(TERMS)) live.push((await sql<{ n: number }[]>`select count(*)::int as n from chunks where tsv @@ to_tsquery('simple', ${t})`)[0]!.n);
  const r = await read(sql, TERMS, CAP);
  const slices = planTiers(candidateTiers(TERMS), sizes, CAP).map((p) => p.slice.toFixed(3));
  console.log(`\n== ${label}\ntier sizes ${sizes}; live chunks ${live}; slices ${slices}\nread from the table ${r.heap}; job-id index entries ${r.jobIndex}; ${r.how}`);
  await sql`select pg_stat_force_next_flush()`;
  const [s] = await sql`
    select c.reltuples, c.relpages, s.n_live_tup, s.n_dead_tup, s.autovacuum_count, s.autoanalyze_count,
           (select count(*)::int from pg_stats where schemaname = 'public' and tablename = 'chunks') as columns_with_stats
    from pg_class c join pg_stat_all_tables s on s.relid = c.oid where c.oid = 'public.chunks'::regclass`;
  console.log(JSON.stringify(s));
  if (full) console.log(r.plan.join("\n"));
}

async function states(db: TestDatabase) {
  await db.sql`alter table chunks set (autovacuum_enabled = false)`;
  await loadFixtureCorpus(db.sql);
  await report(db.sql, "after the crawl, nothing moved");
  await freezeHalfMoved(db.sql, db.url, { tier: 1, size: 58 });
  await report(db.sql, "two of the three words moved", true);
  await freezeHalfMoved(db.sql, db.url, { tier: 1, size: 92 });
  await report(db.sql, "all three words moved, the pending list not emptied yet");
  await db.sql`vacuum analyze chunks`;
  await report(db.sql, "vacuum finished (what the test does now)", true);
}

async function autovacuum(db: TestDatabase) {
  await loadFixtureCorpus(db.sql);
  // From another database: a probe inside this one holds snapshots of its own (PR 5ac).
  const outside = connect(process.env.DATABASE_URL!, { max: 1 });
  const seen = new Map<string, number>();
  const name = new URL(db.url).pathname.slice(1);
  let [came, left] = [false, false];
  const start = Date.now();
  try {
    while (!left && Date.now() - start < 180_000) {
      const r = await read(db.sql, TERMS, CAP);
      const workers = await outside.sql<{ query: string }[]>`select query from pg_stat_activity where datname = ${name} and backend_type = 'autovacuum worker'`;
      const here = workers.some((w) => w.query.includes("public.chunks"));
      left = came && !here;
      came ||= here;
      const key = `${here ? "worker on chunks" : "no worker      "} | job-id entries ${r.jobIndex}, read from the table ${r.heap}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  } finally {
    await outside.close();
  }
  console.log(came ? "searches, by what they read:" : "no worker came in 3 minutes: run it again");
  for (const [k, n] of seen) console.log(`${String(n).padStart(6)}  ${k}`);
}

async function exact(db: TestDatabase) {
  await db.sql`alter table chunks set (autovacuum_enabled = false)`;
  await loadFixtureCorpus(db.sql);
  // A slice holding 911 chunks is 0.5528 to 0.5545 of the job ids, so tiers of 6 and 78: the second
  // tier's 46 chunks, 32 of them counted twice. The new rows are chosen to give that: every chunk
  // from the 32nd last of the tier on, except those holding all three words.
  const [all, two] = candidateTiers(TERMS);
  const cols = "id, job_id, position, heading, text, hash, model, embedding, function, seniority, workplace, countries, regions, salary_max_eur, published_at";
  const [cut] = await db.sql<{ id: string }[]>`select id from chunks where tsv @@ to_tsquery('simple', ${two!}) order by id desc offset 31 limit 1`;
  await db.sql`create table moved as select *, id >= ${cut!.id} and not tsv @@ to_tsquery('simple', ${all!}) as is_new from chunks`;
  await db.sql`truncate chunks`;
  await db.sql.unsafe(`insert into chunks (${cols}) select ${cols} from moved where not is_new order by id`);
  await db.sql`vacuum chunks`;
  await db.sql.unsafe(`insert into chunks (${cols}) select ${cols} from moved where is_new order by id`);
  await freezeHalfMoved(db.sql, db.url, { tier: 1, size: 78 });
  await report(db.sql, "part of the rows new, all three words moved", true);
}

async function full(db: TestDatabase, copies: number) {
  await loadFixtureCorpus(db.sql);
  execFileSync("pnpm", ["scale:standin", String(copies)], { env: { ...process.env, DATABASE_URL: db.url }, stdio: "inherit" });
  const searchPath = "scale, public";
  const own = connect(db.url, { max: 2, searchPath });
  const sql = own.sql;
  try {
    await sql`alter table scale.chunks set (autovacuum_enabled = false)`;
    const words = await sql<{ word: string; df: number; ndoc: number }[]>`
      select word, ndoc, ndoc::float8 / (select count(*) from scale.chunks) as df from scale.term_stats
      where ndoc between ${copies} and (select count(*) / 10 from scale.chunks) order by word`;
    const common = words.filter((w) => w.df > 0.01);
    // Seeded, 1 to 5 words, half of the queries from common words only.
    let seed = 7;
    const pick = (from: readonly (TextTerm & { ndoc: number })[]) => from[Math.floor(((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) * from.length)]!;
    const queries = Array.from({ length: 150 }, (_, i) => Array.from({ length: 1 + (i % 5) }, () => pick(i % 2 ? common : words)));
    // A word just under the cap: 90 new chunks holding it, counted twice, push it over.
    const near = words.filter((w) => w.ndoc === 6 * copies).at(-1)!;
    let before: string[] = [];
    const measure = async (label: string) => {
      const max = new Map<string, { queries: number; table: number; jobIndex: number }>();
      const sizes: string[] = [];
      for (const q of queries) {
        sizes.push(String(await sizesOf(sql, q)));
        const r = await read(sql, q, TEXT_CANDIDATES);
        const m = max.get(r.how) ?? { queries: 0, table: 0, jobIndex: 0 };
        max.set(r.how, { queries: m.queries + 1, table: Math.max(m.table, r.heap), jobIndex: Math.max(m.jobIndex, r.jobIndex) });
      }
      const grown = sizes.filter((s, i) => s !== before[i]).length;
      console.log(`\n== ${label}${before.length ? `; tier sizes changed since the last state in ${grown} of ${queries.length} queries` : ""}\nmost read by one query, per plan (cap ${TEXT_CANDIDATES}):`);
      for (const [how, m] of max) console.log(`  ${how}: ${m.queries} queries, table ${m.table}, job-id index ${m.jobIndex}`);
      before = sizes;
      const size = await sizesOf(sql, [near]);
      const r = await read(sql, [near], TEXT_CANDIDATES);
      const taken = Number(/actual time=\S+ rows=(\d+)/.exec(r.plan.find((l) => /-> {2}Limit/.test(l)) ?? "")?.[1] ?? NaN);
      console.log(`word near the cap: size ${size}, slice ${planTiers(["x"], size, TEXT_CANDIDATES)[0]!.slice.toFixed(3)}, table ${r.heap}, scored ${taken}, ${r.how}`);
    };
    // As search() does it: with filters, the share of jobs passing them enlarges the slice, and a slice
    // that finds under SEARCH_DEPTH chunks is followed by a second read of the same tiers, whole.
    const filtered = async (label: string) => {
      for (const input of FILTERS) {
        const f = parseSearchRequest({ query: "x", filters: input }).request.filters;
        const counted = await countJobs(sql, f, now);
        const share = counted.passing / counted.total;
        const opts = textOptionsOf(counted);
        const byHow = new Map<string, { queries: number; table: number; jobIndex: number; slice: number }>();
        let second = 0;
        let secondTable = 0;
        for (const q of queries) {
          const r = await read(sql, q, TEXT_CANDIDATES, f, opts);
          const sizes = await sizesOf(sql, q);
          const plan = planTiers(candidateTiers(q), sizes, TEXT_CANDIDATES, share);
          const slice = plan.at(-1)?.slice ?? 1;
          const m = byHow.get(r.how) ?? { queries: 0, table: 0, jobIndex: 0, slice: 0 };
          byHow.set(r.how, { queries: m.queries + 1, table: Math.max(m.table, r.heap), jobIndex: Math.max(m.jobIndex, r.jobIndex), slice: Math.max(m.slice, slice) });
          if (slice >= 1 || Number(/actual time=\S+ rows=(\d+)/.exec(r.plan[0]!)![1]) >= SEARCH_DEPTH) continue;
          second++;
          // A share under which the tiers of `plan` just fit, so all are read whole and the next one isn't.
          const upTo = candidateTiers(q).indexOf(plan.at(-1)!.tsquery) + 1;
          const again = await read(sql, q, TEXT_CANDIDATES, f, { ...opts, passFraction: (TEXT_CANDIDATES * 0.999999) / sizes.slice(0, upTo).reduce((x, y) => x + y, 0) });
          secondTable = Math.max(secondTable, again.heap);
        }
        console.log(`\n== ${label}, filter ${JSON.stringify(input)}: ${(share * 100).toFixed(1)}% of the jobs pass`);
        for (const [how, m] of byHow) console.log(`  ${how}: ${m.queries} queries, table ${m.table}, job-id index ${m.jobIndex}, largest slice ${m.slice.toFixed(3)}`);
        console.log(`  second read, tiers whole: ${second} queries${second ? `, table ${secondTable}` : ""}`);
      }
    };
    await measure("clean");
    await filtered("clean");
    const copy = (k: string, where: string) => `insert into scale.chunks
      select c.id + ${k}, md5(c.job_id::text || (${k})::text)::uuid, c.position, c.heading, c.text, c.hash, c.model, c.embedding, c.tsv, c.function, c.seniority,
             c.workplace, c.countries, c.regions, c.salary_max_eur, c.published_at, c.employment_type from public.chunks c${where}`;
    await sql.unsafe(copy("40000000000", ""));
    await sql.unsafe(copy("(50000000000 + k * 100000000)", `, generate_series(1, 14) k where c.tsv @@ to_tsquery('simple', quote_literal('${near.word}'))`));
    await measure("1,645 new rows, not moved");
    // Words move in alphabetical order: once the last common one has, the queries' words have too.
    const last = [common.at(-1)!];
    await freezeHalfMoved(sql, db.url, { terms: last, tier: 0, size: (await sizesOf(sql, last))[0]! + 1, table: "scale.chunks", searchPath });
    await measure("half moved");
    await filtered("half moved");
    await sql`vacuum scale.chunks`;
    await measure("vacuum finished");
  } finally {
    await own.close();
  }
}

async function main() {
  const mode = process.argv[2];
  if (!["states", "autovacuum", "exact", "full"].includes(mode ?? "")) throw new Error("usage: half-moved-index.ts states | autovacuum | exact | full [copies]");
  const db = await createTestDatabase("half_moved");
  try {
    if (mode === "states") await states(db);
    else if (mode === "autovacuum") await autovacuum(db);
    else if (mode === "exact") await exact(db);
    else await full(db, Number(process.argv[3] ?? 312));
  } finally {
    await db.drop();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
