// `pnpm filter:bench`: filtered searches with rare filter values on the full-size stand-in (PR 5t,
// issue #184).
//
// The server answered 503 for "marine biology data pipelines" + part-time: the candidate count and the
// text side each read past the 4 s deadline. This times, for one rare value of every filter kind,
// the statements a search runs for it, against schema `scale` (`pnpm scale:standin`):
//   - EXPLAIN (ANALYZE, BUFFERS) of countCandidates and of the text side (with the share of jobs
//     passing the filters, as search() sizes it), cold (schema `scale` evicted from shared buffers
//     with pg_buffercache_evict, PG 17) and warm (the next run);
//   - the whole search() in hybrid mode with a fake embedder (no Voyage call), cold and warm, its
//     stage line and its top-10 job ids.
// "Cold" here leaves the operating system's page cache warm: on macOS dropping it needs root. The
// The server's cold is colder; buffers read show what a cold run there would fetch.
//
// Flags: --plans <path> writes the full plans; --ids <path> writes each case's top-10 job ids as
// JSON, to diff two runs (before and after a change). Reads no key, calls no API, writes nothing
// outside schema `scale`.

import { writeFileSync } from "node:fs";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { EMBEDDING_REQUEST_DIMENSIONS } from "../src/lib/embedding-config";
import { parseSearchRequest, type SearchRequestInput } from "../src/lib/rag/filters";
import { countJobs, explainCountCandidates, explainTextTerms, queryTerms, search } from "../src/lib/rag/search";
import { formatStageLine, StageClock } from "../src/lib/rag/stage-clock";
import { standInVector } from "../src/lib/rag/test-support/corpus";

// One rare value per filter kind. Synthetic queries; the values are the stand-in's rarest or near it.
// Every board appears 312 times in the stand-in, so no real slug is rare there. For the PR 5t run,
// copy 0 of board plumbline was renamed by hand (3 jobs in scale.jobs, plus a public.companies row);
// on a fresh stand-in "plumbline-rare" matches no job, which still times the company path.
export const CASES: { id: string; input: SearchRequestInput }[] = [
  { id: "part-time", input: { query: "marine biology data pipelines", filters: { employmentTypes: ["PartTime"] } } },
  { id: "contract", input: { query: "customer support tooling", filters: { employmentTypes: ["Contract"] } } },
  { id: "intern", input: { query: "software engineer python", filters: { employmentTypes: ["Intern"] } } },
  { id: "company", input: { query: "data analyst", filters: { companies: ["plumbline-rare"] } } },
  { id: "seniority", input: { query: "product manager roadmap", filters: { seniority: ["staff"] } } },
  { id: "function", input: { query: "store team lead", filters: { functions: ["retail"] } } },
  { id: "salary", input: { query: "backend engineer", filters: { salaryMinEur: 250_000 } } },
  { id: "posted", input: { query: "nurse night shifts", filters: { postedWithinDays: 2 } } },
  { id: "country", input: { query: "warehouse operations", filters: { countries: ["PT"] } } },
  { id: "workplace", input: { query: "frontend react", filters: { workplace: ["hybrid"], employmentTypes: ["PartTime"] } } },
];

const execTime = (plan: string[]) => Number(/Execution Time: ([\d.]+) ms/.exec(plan.join("\n"))?.[1] ?? NaN);
const topBuffers = (plan: string[]) => plan.find((l) => l.trim().startsWith("Buffers:"))?.trim() ?? "";
const arg = (name: string) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);

async function main(): Promise<void> {
  const handle = connect(resolveDatabaseUrl(process.env), { max: 4, searchPath: "scale, public" });
  const { sql } = handle;
  const plans: string[] = [];
  const ids: Record<string, string[]> = {};
  const only = arg("--only");
  try {
    await sql`create extension if not exists pg_buffercache schema scale`;
    const evict = () => sql`
      select count(scale.pg_buffercache_evict(b.bufferid)) from scale.pg_buffercache b
      join pg_class c on c.relfilenode = b.relfilenode
      join pg_namespace s on s.oid = c.relnamespace
      where s.nspname in ('scale', 'pg_toast') and b.reldatabase = (select oid from pg_database where datname = current_database())`;
    const [n] = await sql<{ n: number }[]>`select count(*)::int as n from chunks`;
    console.log(`scale.chunks: ${n?.n} chunks`);
    const now = new Date();
    const embedder = async (text: string) => ({ embedding: standInVector(text.length * 7919, EMBEDDING_REQUEST_DIMENSIONS), tokens: 1 });
    for (const c of CASES) {
      if (only && c.id !== only) continue;
      const f = parseSearchRequest(c.input).request.filters;
      const counted = await countJobs(sql, f, now);
      const terms = await queryTerms(sql, parseSearchRequest(c.input).request.query);
      const opts = counted.total > 0 ? { passFraction: counted.passing / counted.total } : {};

      await evict();
      const candCold = await explainCountCandidates(sql, f, now);
      const candWarm = await explainCountCandidates(sql, f, now);
      await evict();
      const textCold = await explainTextTerms(sql, terms.kept, f, now, opts);
      const textWarm = await explainTextTerms(sql, terms.kept, f, now, opts);

      const once = async () => {
        const clock = new StageClock();
        const r = await search({ sql, embedder, clock, now: () => now }, { ...c.input, noCache: true });
        return { line: formatStageLine("ok", r.timings.total ?? NaN, clock.read()), r };
      };
      await evict();
      const cold = await once();
      await once();
      const warm = await once();
      ids[c.id] = warm.r.jobs.slice(0, 10).map((j) => j.jobId);

      console.log(`\n## ${c.id}: "${c.input.query}" ${JSON.stringify(c.input.filters)} · ${counted.passing} of ${counted.total} jobs pass`);
      console.log(`countCandidates: cold ${execTime(candCold).toFixed(1)} ms (${topBuffers(candCold)}) · warm ${execTime(candWarm).toFixed(1)} ms`);
      console.log(`text side:       cold ${execTime(textCold).toFixed(1)} ms (${topBuffers(textCold)}) · warm ${execTime(textWarm).toFixed(1)} ms`);
      console.log(`search() cold: ${cold.line} · path ${cold.r.vector.path} (${cold.r.vector.candidates ?? "-"} candidates)`);
      console.log(`search() warm: ${warm.line}`);
      plans.push(`## ${c.id}`, "### countCandidates cold", ...candCold, "### text cold", ...textCold, "");
    }
  } finally {
    await handle.close();
  }
  const plansPath = arg("--plans");
  if (plansPath) writeFileSync(plansPath, plans.join("\n"));
  const idsPath = arg("--ids");
  if (idsPath) writeFileSync(idsPath, JSON.stringify(ids, null, 2));
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
