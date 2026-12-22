import { connect, createTestDatabase, loadFixtureCorpus } from "./probe";
import { candidateTiers, explainTextTerms } from "../search";
import { parseSearchRequest } from "../filters";
import { CORPUS_DATE } from "../../../../scripts/corpus/generate";
const filters = parseSearchRequest({ query: "x" }).request.filters;
const terms = [{ word: "engin", df: 0.05 }, { word: "python", df: 0.02 }, { word: "kubernet", df: 0.005 }];
const now = new Date(CORPUS_DATE);
// MODE manual: a throttled VACUUM of ours. auto: only Postgres' own worker, table throttled. bare: worker, unthrottled.
const mode = process.argv[2] ?? "manual";
const db = await createTestDatabase("p5ad");
const rowsOf = (p: string[], re: RegExp) => p.flatMap((l) => { const m = re.exec(l); return m && /rows=(\d+) loops/.test(l) ? [Number(/actual time=\S+ rows=(\d+)/.exec(l)![1])] : []; });
try {
  if (mode === "manual") await db.sql`alter table chunks set (autovacuum_enabled = false)`;
  if (mode === "auto") await db.sql`alter table chunks set (autovacuum_vacuum_cost_delay = 1, autovacuum_vacuum_cost_limit = 1)`;
  await loadFixtureCorpus(db.sql);
  // exact slice sizes that give 911 live chunks
  const [r] = await db.sql`select count(*) filter (where cum = 911)::int as hits, max(job_id::text) filter (where cum = 911) as last,
     (select min(job_id::text) from (select job_id, sum(count(*)) over (order by job_id) cum from chunks group by job_id) y where cum > 911) as next
     from (select job_id, sum(count(*)) over (order by job_id) cum from chunks group by job_id) x`;
  const f = (u: string | null) => u === null ? NaN : parseInt(u.slice(0, 8), 16) / 2 ** 32;
  console.log("911 live chunks in a job-id slice possible:", r, "slice in", f(r!.last), f(r!.next));
  if (mode === "manual" && r!.hits) for (let a = 0; a <= 12; a++) for (let b = 40; b <= 110; b++) { const s = ((60 - a) * 0.8) / b; if (a + b > 60 && s > f(r!.last) && s <= f(r!.next)) console.log("  sizes giving 911:", a, b, s.toFixed(4)); }
  const watch = connect(process.env.DATABASE_URL!, { max: 1 }); // from outside the test's database
  const vac = connect(db.url, { max: 1 });
  let done = mode !== "manual";
  let sawWorker = false;
  if (mode === "manual") {
    await vac.sql`select set_config('vacuum_cost_delay','1',false), set_config('vacuum_cost_limit','1',false)`;
    void vac.sql`vacuum (index_cleanup on) chunks`.then(() => (done = true));
  }
  const name = new URL(db.url).pathname.slice(1);
  const seen = new Map<string, number>(); let n = 0, red = 0, printed = false; const t0 = Date.now(); let after = 0;
  while (after < 20 && Date.now() - t0 < 170_000) {
    n++;
    const plan = await explainTextTerms(db.sql, terms, filters, now, { candidates: 60 });
    const w = await watch.sql`select query from pg_stat_activity where datname=${name} and backend_type='autovacuum worker'`;
    if (w.some((x) => /public\.chunks/.test(x.query))) sawWorker = true;
    if ((mode === "manual" && done) || (mode !== "manual" && sawWorker && !w.length)) after++;
    const slice = rowsOf(plan, /Bitmap Index Scan on chunks_job_id_idx/), tsv = rowsOf(plan, /Bitmap Index Scan on chunks_tsv_idx/);
    const removed = plan.filter((l) => /Rows Removed by Filter: (\d{2,})/.test(l)).map((l) => l.trim());
    const k = `slice bitmap ${slice} | tsv bitmaps ${tsv} | ${removed} | ${plan.some((l) => l.includes("BitmapAnd")) ? "AND" : "filter"} worker=${w.length ? String(w[0]!.query).slice(0, 40) : "-"}`;
    seen.set(k, (seen.get(k) ?? 0) + 1);
    if (slice.some((x) => x >= 60)) { red++; if ((!printed || slice.includes(911)) && process.argv[3]) { printed = true; console.log(plan.join("\n")); } }
  }
  console.log(`mode ${mode}: ${n} reads, ${red} red (slice bitmap >= 60), worker seen ${sawWorker}, ${Date.now() - t0} ms`);
  for (const [k, c] of seen) console.log(c, k);
  const [s] = await db.sql`select n_live_tup, n_dead_tup, autoanalyze_count, autovacuum_count from pg_stat_user_tables where relid='public.chunks'::regclass`;
  console.log(s);
  await watch.close(); await vac.close();
} finally { await db.drop(); }
