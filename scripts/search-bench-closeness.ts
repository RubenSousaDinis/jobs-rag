// `pnpm search:bench --closeness` (PR 5m, issue #68): what the "nothing close" rule sees for real
// queries and junk, so NOTHING_CLOSE_SIMILARITY (src/lib/rag/search.ts) comes from measured
// similarities, not a guess. One hybrid search per query, through the bench's read-only connection
// and the service's embedder: ~26 Voyage queries a run, a few hundred tokens. Prints the query, its
// best similarity, whether any word is in the corpus, and the flag; never the database's address.
//
// The queries are written for this repo, not taken from any ad. "real" ones are what a job seeker
// would type (five of them misspelt); "junk" ones are keyboard mash or off-domain. Nobody judged
// which jobs are right for them: they test the flag, not the ranking.

import type { Sql } from "postgres";
import type { QueryEmbedder } from "../src/lib/rag/query-cache";
import { NOTHING_CLOSE_SIMILARITY, search, type SearchResult } from "../src/lib/rag/search";

export type ClosenessKind = "real" | "typo" | "junk";
export interface ClosenessQuery {
  id: string;
  kind: ClosenessKind;
  query: string;
}

const real = (id: string, query: string): ClosenessQuery => ({ id, kind: "real", query });
const typo = (id: string, query: string): ClosenessQuery => ({ id, kind: "typo", query });
const junk = (id: string, query: string): ClosenessQuery => ({ id, kind: "junk", query });

export const CLOSENESS_QUERIES: readonly ClosenessQuery[] = [
  real("R1", "senior backend engineer go kubernetes"),
  real("R2", "frontend developer react typescript"),
  real("R3", "machine learning engineer"),
  real("R4", "product designer for a fintech app"),
  real("R5", "customer support"),
  real("R6", "delivery driver cargo bike van"),
  real("R7", "data analyst sql"),
  real("R8", "OCaml compiler"),
  real("R9", "engineering manager platform team"),
  real("R10", "warehouse shift lead"),
  typo("T1", "bakend enginer berlin"),
  typo("T2", "frontnd developr reakt"),
  typo("T3", "machin lerning enginer"),
  typo("T4", "custmer suport"),
  typo("T5", "bakend enginer"),
  typo("T6", "pyhton develper"),
  junk("J1", "zxqv flurb glorp wibblequat"),
  junk("J2", "asdfgh qwerty uiop"),
  junk("J3", "blorptastic snerfwangle"),
  junk("J4", "lorem ipsum dolor sit amet"),
  junk("J5", "ffffffff"),
  junk("J6", "chocolate cake recipe"),
  junk("J7", "weather tomorrow lisbon"),
  junk("J8", "best pizza near me"),
  junk("J9", "quantum unicorn dragon taxidermy"),
  junk("J10", "🍕🍕🍕"),
];

export interface ClosenessRow {
  q: ClosenessQuery;
  closeness: SearchResult["closeness"];
  textHits: number;
  jobs: number;
  degraded: string | null;
}

const fmt = (x: number | null | undefined) => (x === null || x === undefined ? "—" : x.toFixed(3));

/** One markdown table row: `| T1 | typo | bakend enginer berlin | 0.512 | yes | 37 | no |`. */
export function formatClosenessRow(r: ClosenessRow): string {
  const c = r.closeness;
  const yn = (b: boolean | undefined) => (b === undefined ? "—" : b ? "yes" : "no");
  const flag = r.degraded ? `— (${r.degraded})` : yn(c?.nothingClose);
  return `| ${r.q.id} | ${r.q.kind} | ${r.q.query} | ${fmt(c?.bestSimilarity)} | ${yn(c?.textMatched)} | ${r.textHits} | ${flag} |`;
}

/** Lowest and highest best similarity per kind, so the gap the constant sits in is one line each. */
export function closenessSpread(rows: readonly ClosenessRow[]): string[] {
  return (["real", "typo", "junk"] as const).map((kind) => {
    const sims = rows.filter((r) => r.q.kind === kind).map((r) => r.closeness?.bestSimilarity).filter((s): s is number => typeof s === "number");
    if (sims.length === 0) return `${kind}: no similarity`;
    return `${kind}: best similarity ${Math.min(...sims).toFixed(3)} to ${Math.max(...sims).toFixed(3)} (n=${sims.length})`;
  });
}

export async function runClosenessBench(deps: { sql: Sql; embedder: QueryEmbedder | null; log: (line: string) => void }): Promise<ClosenessRow[]> {
  const { sql, embedder, log } = deps;
  let tokens = 0;
  const rows: ClosenessRow[] = [];
  for (const q of CLOSENESS_QUERIES) {
    const r = await search({ sql, embedder }, { query: q.query, mode: "hybrid", noCache: true });
    tokens += r.embedding.tokens;
    const d = r.mode.degraded;
    rows.push({ q, closeness: r.closeness, textHits: r.text.hits, jobs: r.jobs.length, degraded: d ? `${d.reason} ${d.detail}` : null });
  }
  const first = rows.length > 0 ? await sql<{ jobs: number; chunks: number }[]>`select (select count(*) from jobs)::int as jobs, (select count(*) from chunks where embedding is not null)::int as chunks` : [];
  log(`## closeness bench: ${first[0]?.jobs ?? "?"} jobs, ${first[0]?.chunks ?? "?"} chunks with a vector; NOTHING_CLOSE_SIMILARITY ${NOTHING_CLOSE_SIMILARITY}`);
  log("");
  log("| id | kind | query | best similarity | a word in the corpus | text hits | nothing close |");
  log("|---|---|---|---|---|---|---|");
  for (const r of rows) log(formatClosenessRow(r));
  log("");
  for (const line of closenessSpread(rows)) log(line);
  log(`Voyage tokens this run: ${tokens} (${rows.length} searches)`);
  return rows;
}
