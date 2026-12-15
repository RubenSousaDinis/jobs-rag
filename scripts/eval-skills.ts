// `pnpm eval:skills --corpus pilot --mode text [--save]`: the named-skill series (eval/named-skill.ts)
// through the production search, on whichever corpus DATABASE_URL points at. PR 5g; lesson 05g.
//
// Only a throwaway copy: the database's name must start with jobsrag_eng_ or jobsrag_test_, so the
// jobsrag database (the pilot itself) is never searched from here. Relevance is computed in that
// database (eval/named-skill.ts) and never written anywhere.
//
// Vector and hybrid embed each query once (~5 tokens, VOYAGE_API_KEY) and cache it in the throwaway
// database's query_cache; a second run, with or without the key, reads the cache and costs nothing.
// Without the key a cache miss stops the run. The tokens spent are printed.
//
// After the series it prints the bug report's three queries (2026-12-15): the ranks of the cards
// whose ad mentions "ruby".
//
// --save appends one row to eval/named-skill-results.json and docs/eval-results.md' series table.

import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import type { SearchRequestInput } from "../src/lib/rag/filters";
import { voyageQueryEmbedder, type QueryEmbedder } from "../src/lib/rag/query-cache";
import { search, type SearchResult } from "../src/lib/rag/search";
import {
  PRECISION_K,
  RECALL_K,
  SKILL_SERIES,
  SKILL_SERIES_FILE,
  scoreSkillQuery,
  seriesVersion,
  summariseSkills,
  techPattern,
  type SkillRow,
  type SkillScore,
} from "../eval/named-skill";

const USAGE = "usage: pnpm eval:skills --corpus <label> --mode text|vector|hybrid [--save]";
const RESULTS_JSON = "eval/named-skill-results.json";
const RESULTS_MD = "docs/eval-results.md";
const MD_ANCHOR = "<!-- named-skill rows -->";

const BUG_QUERIES: { label: string; input: SearchRequestInput }[] = [
  { label: "backend engineer ruby remote", input: { query: "backend engineer ruby remote" } },
  { label: "backend engineer ruby + remote filter", input: { query: "backend engineer ruby", filters: { workplace: ["remote"] } } },
  { label: "ruby", input: { query: "ruby" } },
];

function parseArgs(argv: readonly string[]) {
  let corpus: string | null = null;
  let mode: SkillRow["mode"] | null = null;
  let save = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--corpus") corpus = argv[++i] ?? null;
    else if (a === "--mode") mode = argv[++i] as SkillRow["mode"];
    else if (a === "--save") save = true;
    else throw new Error(`unknown argument ${a}\n${USAGE}`);
  }
  if (!corpus || !mode || !["text", "vector", "hybrid"].includes(mode)) throw new Error(USAGE);
  return { corpus, mode, save };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** Short sha, +dirty when tracked files other than the two eval series' results files changed. */
function commitLabel(): string {
  const sha = execFileSync("git", ["rev-parse", "--short", "HEAD"]).toString().trim();
  const dirty = execFileSync("git", ["status", "--porcelain", "--", ".", `:!${RESULTS_JSON}`, `:!${RESULTS_MD}`, ":!eval/results.json"]).toString().trim();
  return dirty ? `${sha}+dirty` : sha;
}

async function main() {
  const { corpus, mode, save } = parseArgs(process.argv.slice(2));
  const key = process.env.VOYAGE_API_KEY?.trim();
  const handle = connect(resolveDatabaseUrl(process.env), { max: 4 });
  const sql = handle.sql;
  let tokens = 0;
  try {
    const [row] = await sql<{ name: string }[]>`select current_database() as name`;
    const name = row?.name ?? "";
    if (!/^jobsrag_(eng|test)_[a-z0-9_]+$/.test(name)) throw new Error(`refusing to run in database ${JSON.stringify(name)}: only jobsrag_eng_* or jobsrag_test_* copies`);
    // Without a key, vector and hybrid run from the database's query cache alone: embedQuery reads
    // the cache before it calls the embedder, so this one is only reached on a miss, and it fails,
    // which degrades the search to text and stops the run (the mode check below).
    const cacheOnly: QueryEmbedder = () => Promise.reject(new Error("no VOYAGE_API_KEY and the query is not in query_cache"));
    const embedder = key ? voyageQueryEmbedder({ apiKey: key, fetch }) : mode === "text" ? null : cacheOnly;
    const run = async (input: SearchRequestInput): Promise<SearchResult> => {
      const r = await search({ sql, embedder }, { ...input, mode, limit: RECALL_K });
      if (r.mode.used !== mode) throw new Error(`asked for ${mode}, ran ${r.mode.used}: ${JSON.stringify(r.mode.degraded)}`);
      if (r.embedding.source === "embedder") tokens += r.embedding.tokens;
      return r;
    };
    const keyOf = new Map<string, string>();
    const cardKeys = async (r: SearchResult) => {
      const ids = r.jobs.map((j) => j.jobId).filter((id) => !keyOf.has(id));
      if (ids.length) for (const row of await sql<{ id: string; k: string }[]>`select id, dedupe_key as k from jobs where id = any(${ids}::uuid[])`) keyOf.set(row.id, row.k);
      return r.jobs.map((j) => keyOf.get(j.jobId)!);
    };

    const scores: SkillScore[] = [];
    console.log(`== named-skill series · ${mode} · ${corpus} · ${SKILL_SERIES.length} queries`);
    for (const q of SKILL_SERIES) {
      const rel = await sql<{ k: string }[]>`
        select distinct j.dedupe_key as k from chunks c join jobs j on j.id = c.job_id
        where c.text ~* ${techPattern(q.tech)} ${q.remote ? sql`and j.workplace = 'remote'` : sql``}`;
      const r = await run({ query: q.query, filters: q.remote ? { workplace: ["remote"] } : {} });
      const score = scoreSkillQuery(q.id, await cardKeys(r), new Set(rel.map((x) => x.k)));
      scores.push(score);
      console.log(
        `${q.id}  ${`${q.query}${q.remote ? " [remote]" : ""}`.padEnd(40)} relevant ${String(score.relevant).padStart(3)}  P@${PRECISION_K} ${pct(score.precision).padStart(6)}  R@${RECALL_K} ${pct(score.recall).padStart(6)}  ranks ${score.ranks.join(",") || "-"}`,
      );
    }
    const s = summariseSkills(scores);
    console.log(`\n${mode} · precision@${PRECISION_K} ${pct(s.precisionAtK)} · recall@${RECALL_K} ${pct(s.recallAtK)} · ${s.zeroAtK} of ${s.queries} with no relevant card in the top ${PRECISION_K}`);

    console.log(`\n== the bug report's queries · ${mode} · ranks of cards whose ad mentions "ruby"`);
    for (const b of BUG_QUERIES) {
      const r = await run(b.input);
      const ids = r.jobs.map((j) => j.jobId);
      const ruby = new Set(
        ids.length
          ? (await sql<{ id: string }[]>`select distinct c.job_id as id from chunks c where c.job_id = any(${ids}::uuid[]) and c.text ~* ${techPattern("ruby")}`).map((x) => x.id)
          : [],
      );
      const ranks = r.jobs.flatMap((j, i) => (j.copies.some((c) => ruby.has(c.jobId)) ? [i + 1] : []));
      console.log(`${b.label.padEnd(40)} ${ranks.length} of ${r.jobs.length} cards · ranks ${ranks.join(",") || "-"}`);
    }
    console.log(`\nVoyage tokens this run: ${tokens}`);

    if (save) {
      const row: SkillRow = {
        date: new Date().toISOString().slice(0, 10),
        commit: commitLabel(),
        corpus,
        mode,
        series: { file: SKILL_SERIES_FILE, version: seriesVersion(), queries: s.queries },
        precisionK: PRECISION_K,
        recallK: RECALL_K,
        precisionAtK: s.precisionAtK,
        recallAtK: s.recallAtK,
        zeroAtK: s.zeroAtK,
        perQuery: scores.map(({ id, relevant, precision, recall }) => ({ id, relevant, precision, recall })),
      };
      const existing: unknown[] = await readFile(RESULTS_JSON, "utf8").then((t) => JSON.parse(t) as unknown[], () => []);
      await writeFile(RESULTS_JSON, `${JSON.stringify([...existing, row], null, 2)}\n`);
      const md = await readFile(RESULTS_MD, "utf8");
      if (!md.includes(MD_ANCHOR)) throw new Error(`${RESULTS_MD} has no ${MD_ANCHOR} line to append after`);
      const line = `| ${row.date} | ${row.commit} | ${row.corpus} | ${row.mode} | ${row.series.version} | ${pct(row.precisionAtK)} | ${pct(row.recallAtK)} | ${row.zeroAtK} of ${row.series.queries} |`;
      await writeFile(RESULTS_MD, md.replace(MD_ANCHOR, `${line}\n${MD_ANCHOR}`));
      console.log(`saved: ${line}`);
    }
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
