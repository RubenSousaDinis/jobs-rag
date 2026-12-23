import { connect } from "./probe";
import { readFileSync } from "node:fs";
import { candidateTiers, explainTextTerms, planTiers, tierSize, TEXT_CANDIDATES, type TextTerm } from "../search";
import { parseSearchRequest } from "../filters";
import { CORPUS_DATE } from "../../../../scripts/corpus/generate";
const u = new URL(process.env.DATABASE_URL!); u.pathname = "/" + readFileSync("/tmp/5ad-big", "utf8").trim();
const h = connect(u.toString(), { max: 2, searchPath: "scale, public" }), sql = h.sql;
const filters = parseSearchRequest({ query: "x" }).request.filters, now = new Date(CORPUS_DATE);
const N = 487032;
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const act = (l: string) => Number(/actual time=\S+ rows=(\d+)/.exec(l)?.[1] ?? 0);
async function measure(terms: TextTerm[]) {
  const plan = await explainTextTerms(sql, terms, filters, now);
  let heap = 0;
  plan.forEach((l, i) => { if (/Bitmap Heap Scan on chunks|Seq Scan on chunks|Index Scan using/.test(l)) { heap += act(l); for (let j = i + 1; j < plan.length && !plan[j]!.includes("->"); j++) heap += Number(/Rows Removed by (?:Filter|Index Recheck): (\d+)/.exec(plan[j]!)?.[1] ?? 0); } });
  const jobIdx = plan.filter((l) => /Bitmap Index Scan on chunks_job_id/.test(l)).map(act).reduce((a, b) => a + b, 0);
  const shape = plan.some((l) => l.includes("BitmapAnd")) ? "AND" : jobIdx ? "job-id only" : plan.some((l) => /Filter: \(job_id <|Filter: \(c.*job_id/.test(l)) ? "words, job id as filter" : plan.some((l) => l.includes("job_id <")) ? "words, job id as filter" : "words, no slice";
  return { shape, heap, jobIdx, ms: Number(/Execution Time: ([\d.]+)/.exec(plan.at(-1)!)![1]), plan };
}
const sizesOf = (terms: TextTerm[]) => sql.begin(async (t) => { const o: number[] = []; for (const x of candidateTiers(terms)) o.push((await tierSize(t as never, x)) ?? NaN); return o; });
const words = (await sql<{ word: string; df: number }[]>`select word, ndoc::float8 / ${N} as df from scale.term_stats where ndoc between 312 and ${Math.floor(0.1 * N)} order by word`.catch(async (e) => { console.log(e.message, (await sql`select column_name from information_schema.columns where table_name='term_stats'`).map((r) => r.column_name)); process.exit(1); })) as TextTerm[];
const queries: TextTerm[][] = [];
// Half uniform over words, half weighted to common ones; 1 to 5 words.
const common = words.filter((w) => w.df! > 0.01);
for (let i = 0; i < 150; i++) { const k = 1 + (i % 5); const pool = i % 2 ? common : words; queries.push(Array.from({ length: k }, () => pool[Math.floor(rnd() * pool.length)]!)); }
const near = words.filter((w) => Math.round(w.df! * N) === 1872);
const nearQ = near.slice(0, 10).map((w) => [w]);
async function all(label: string, qs: TextTerm[][]) {
  const by = new Map<string, { n: number; heap: number; jobIdx: number; ms: number }>(); let worst: Awaited<ReturnType<typeof measure>> | null = null, worstQ: TextTerm[] = [];
  for (const q of qs) { const m = await measure(q); const b = by.get(m.shape) ?? { n: 0, heap: 0, jobIdx: 0, ms: 0 }; b.n++; b.heap = Math.max(b.heap, m.heap); b.jobIdx = Math.max(b.jobIdx, m.jobIdx); b.ms = Math.max(b.ms, m.ms); by.set(m.shape, b); if (!worst || m.heap > worst.heap) { worst = m; worstQ = q; } }
  console.log(`\n== ${label} (cap ${TEXT_CANDIDATES}); max per shape`); for (const [k, v] of by) console.log(k.padEnd(26), JSON.stringify(v));
  const s = await sizesOf(worstQ); console.log("worst heap", worst!.heap, worst!.shape, worstQ.map((w) => `${w.word}:${Math.round(w.df! * N)}`).join(" "), "sizes", s, "slices", planTiers(candidateTiers(worstQ), s, TEXT_CANDIDATES).map((p) => p.slice.toFixed(3)).join());
}
try {
  await sql`alter table scale.chunks set (autovacuum_enabled = false)`;
  await sql`delete from scale.chunks where id >= 40000000000`; await sql`vacuum analyze scale.chunks`;
  await all("clean, sampled", queries); await all("clean, words of 1,872 chunks", nearQ);
  const w = near.at(-1)!; const late = common.at(-1)!; console.log("near", w.word, "late", late.word);
  // One crawl's new rows: a whole fixture copy (1,561) and 98 more ads with the near-cap word.
  const cols = (k: string) => `c.id + ${k}, md5(c.job_id::text || (${k})::text)::uuid, c.position, c.heading, c.text, c.hash, c.model, c.embedding, c.tsv, c.function, c.seniority, c.workplace, c.countries, c.regions, c.salary_max_eur, c.published_at, c.employment_type`;
  await sql.unsafe(`insert into scale.chunks select ${cols("40000000000")} from public.chunks c`);
  await sql.unsafe(`insert into scale.chunks select ${cols("(50000000000 + k * 100000000)")} from public.chunks c, generate_series(1, 14) k where c.tsv @@ to_tsquery('simple', quote_literal('${w.word}'))`);
  await sql`create extension if not exists pgstattuple`.catch(() => {});
  const idx = (await sql`select indexrelid::regclass::text i from pg_index where indrelid='scale.chunks'::regclass and indexrelid::regclass::text like '%tsv%'`)[0]!.i;
  const pend = async () => console.log("pending list:", (await sql`select pending_pages, pending_tuples from pgstatginindex(${idx}::regclass)`)[0]);
  await pend();
  console.log("near word sizes", w.word, await sizesOf([w]));
  await all("rows pending, sampled", queries); await all("rows pending, near word", [[w]]);
  const sig = async () => { const o: string[] = []; for (const q of queries) o.push(String(await sizesOf(q))); return o; }; const sigBefore = await sig(); const before = (await sizesOf([late]))[0]!;
  const v = connect(u.toString(), { max: 1, searchPath: "scale, public" });
  await v.sql`select set_config('vacuum_cost_delay','2',false), set_config('vacuum_cost_limit','1',false)`;
  const [b] = await v.sql`select pg_backend_pid() pid`;
  const vac = v.sql`vacuum (index_cleanup on) scale.chunks`.then(() => "finished", (e) => e.message);
  for (;;) { if ((await sizesOf([late]))[0]! > before) break; }
  await sql`select pg_cancel_backend(${b!.pid})`; console.log("vacuum:", await vac); await pend();
  console.log("near word sizes", await sizesOf([w]));
  { const x = await sig(); console.log("queries whose tier sizes grew:", x.filter((y, i) => y !== sigBefore[i]).length, "of", queries.length); }
  await all("half moved (vacuum cancelled), sampled", queries); await all("half moved, near word", [[w]]);
  const m = await measure([w]); console.log(m.plan.filter((l) => /Scan on chunks|BitmapAnd|Removed|Heap Blocks|Limit|job_id </.test(l)).join("\n"));
  await v.close(); await sql`vacuum scale.chunks`;
  await all("vacuum finished, near word", [[w]]);
} finally { await h.close(); }
