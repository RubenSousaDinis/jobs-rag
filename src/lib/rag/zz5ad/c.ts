// Part of the rows already in the main index, the rest pending, then a throttled vacuum: is 911 reachable?
import { connect, createTestDatabase, loadFixtureCorpus } from "./probe";
import { candidateTiers, explainTextTerms } from "../search";
import { parseSearchRequest } from "../filters";
import { CORPUS_DATE } from "../../../../scripts/corpus/generate";
const filters = parseSearchRequest({ query: "x" }).request.filters;
const terms = [{ word: "engin", df: 0.05 }, { word: "python", df: 0.02 }, { word: "kubernet", df: 0.005 }];
const now = new Date(CORPUS_DATE), tiers = candidateTiers(terms);
const db = await createTestDatabase("p5ad");
const cols = "id, job_id, position, heading, text, hash, model, embedding, function, seniority, workplace, countries, regions, salary_max_eur, published_at";
try {
  await db.sql`alter table chunks set (autovacuum_enabled = false)`;
  await loadFixtureCorpus(db.sql);
  // the id after which exactly 32 two-word chunks remain
  const [c] = await db.sql`select id, (select count(*)::int from chunks x where x.id >= c.id) pending, (select count(*)::int from chunks x where x.id >= c.id and tsv @@ to_tsquery('simple', ${tiers[0]!})) three from chunks c where tsv @@ to_tsquery('simple', ${tiers[1]!}) order by id desc offset 31 limit 1`;
  console.log("pending rows", c);
  await db.sql.unsafe(`create table moved as select ${cols} from chunks; truncate chunks; insert into chunks (${cols}) select ${cols} from moved where id < ${c!.id} order by id; `);
  await db.sql`vacuum chunks`;
  await db.sql.unsafe(`insert into chunks (${cols}) select ${cols} from moved where id >= ${c!.id} order by id`);
  const vac = connect(db.url, { max: 1 }); let done = false;
  await vac.sql`select set_config('vacuum_cost_delay','1',false), set_config('vacuum_cost_limit','1',false)`;
  void vac.sql`vacuum chunks`.then(() => (done = true));
  const seen = new Map<string, number>(); let shown = false;
  while (!done) {
    const plan = await explainTextTerms(db.sql, terms, filters, now, { candidates: 60 });
    const sl = plan.filter((l) => l.includes("Scan on chunks_job_id_idx")).map((l) => /actual time=\S+ rows=(\d+)/.exec(l)![1]).join();
    seen.set(sl, (seen.get(sl) ?? 0) + 1);
    if (sl === "911" && !shown) { shown = true; console.log(plan.filter((l) => /Scan on chunks|Removed|Heap Blocks|Limit|job_id </.test(l)).join("\n")); }
  }
  console.log(Object.fromEntries(seen)); await vac.close();
} finally { await db.drop(); }
