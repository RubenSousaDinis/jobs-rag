import { connect } from "../../db/client";
import { createTestDatabase } from "../../db/test-support/db";
import { parseSearchRequest } from "../filters";
import { candidateTiers, explainTextTerms, planTiers, tierSize } from "../search";
import { loadFixtureCorpus } from "../test-support/corpus";
import { CORPUS_DATE } from "../../../../scripts/corpus/generate";
type S = Awaited<ReturnType<typeof createTestDatabase>>["sql"];
const filters = parseSearchRequest({ query: "x" }).request.filters;
const terms = [{ word: "engin", df: 0.05 }, { word: "python", df: 0.02 }, { word: "kubernet", df: 0.005 }];
const CAP = 60, now = new Date(CORPUS_DATE), tiers = candidateTiers(terms);
const short = (p: string[]) => p.filter((l) => /Scan|Limit|Append|BitmapAnd|Removed|Nested|Heap Blocks/.test(l)).map((l) => l.slice(0, 150)).join("\n");
export async function show(sql: S, label: string, full = false) {
  const sizes = await sql.begin(async (t) => { const o: (number|null)[] = []; for (const x of tiers) o.push(await tierSize(t as unknown as S, x)); return o; });
  const live: number[] = [];
  for (const x of tiers) live.push((await sql`select count(*)::int n from chunks where tsv @@ to_tsquery('simple', ${x})`)[0]!.n);
  const plan = await explainTextTerms(sql, terms, filters, now, { candidates: CAP });
  const slices = planTiers(tiers, sizes as number[], CAP).map((p) => p.slice.toFixed(4));
  console.log(`\n##### ${label}: sizes ${sizes} live ${live} slices ${slices}`);
  const [c] = await sql`select reltuples, relpages, (select count(*)::int from chunks) n, (select count(*)::int from pg_stats where tablename='chunks' and schemaname='public') stats from pg_class where oid='public.chunks'::regclass`;
  await sql`select pg_stat_force_next_flush()`; await sql`select pg_stat_clear_snapshot()`;
  const [s] = await sql`select n_live_tup, n_dead_tup, autoanalyze_count aa, autovacuum_count av from pg_stat_user_tables where relid='public.chunks'::regclass`;
  console.log(JSON.stringify({ ...c, ...s }));
  console.log(full ? plan.join("\n") : short(plan));
}
export { connect, createTestDatabase, loadFixtureCorpus };
