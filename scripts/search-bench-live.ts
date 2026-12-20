// `pnpm search:bench --live` (PR 5l, issues #121 and #130): the search the service runs, timed
// where it runs. On the server it is `docker compose run --rm service pnpm search:bench --live`, a
// fresh container from the service's image with the service's environment.
//
// What makes it the service's search, not a look-alike:
//   - the pool comes from connectLikeService (src/service/main.ts), the function the service opens
//     its own with; only the statement limit (120 s, so a slow stage is measured instead of
//     cancelled at the service's 4 s) and read-only differ
//   - the embedder is queryEmbedderFromEnv, the service's (2 s, no retry: a slow Voyage turns a
//     search text-only here as it does there, and the line says so)
//   - search() itself, so its per-transaction settings (textSettings, vectorSettings) apply
//
// Safe to point at the production corpus: every transaction is read-only by a connection
// parameter, so Postgres itself refuses a write; `noCache` keeps the query cache out of it (no
// read, no write). Prints stage names, numbers and query plans: never the database's address or
// name, any environment value, or a query's results.

import type { Sql } from "postgres";
import type { DbHandle } from "../src/lib/db/client";
import { parseSearchRequest, type SearchRequestInput } from "../src/lib/rag/filters";
import type { QueryEmbedder } from "../src/lib/rag/query-cache";
import { countJobs, explainCountJobs, explainTextTerms, queryTerms, search, type SearchResult } from "../src/lib/rag/search";
import { formatStageLine, StageClock, type StageReading } from "../src/lib/rag/stage-clock";
import { searchInput } from "../src/lib/llm/match/retrieve";
import { connectLikeService } from "../src/service/main";
import { CV_BENCH_QUERIES } from "./search-bench-cv-queries";
import { GEO_BENCH_QUERIES } from "./search-bench-geo-queries";
import { BENCH_QUERIES } from "./search-bench-queries";

export const BENCH_STATEMENT_TIMEOUT_MS = 120_000;
export const BENCH_APPLICATION_NAME = "jobs-rag-search-bench";

export type Group = "plain" | "cv" | "geo" | "rare";
export interface LiveQuery {
  group: Group;
  id: string;
  input: SearchRequestInput;
}

const RARE_FILTER_QUERIES: readonly { id: string; query: string; filters: SearchRequestInput["filters"] }[] = [
  { id: "R1", query: "marine biology data pipelines", filters: { employmentTypes: ["PartTime"] } },
  { id: "R2", query: "customer support tooling", filters: { employmentTypes: ["Contract"] } },
  { id: "R3", query: "software engineer python", filters: { employmentTypes: ["Intern"] } },
  { id: "R4", query: "frontend react", filters: { workplace: ["hybrid"], employmentTypes: ["PartTime"] } },
];

// Six of the 50 plain queries: three unfiltered, three with a non-location filter. The location
// filters are the geo group's.
const PLAIN_PICKS = [0, 2, 3, 7, 17, 26] as const;

export const LIVE_QUERIES: readonly LiveQuery[] = [
  ...PLAIN_PICKS.map((i, n) => {
    const b = BENCH_QUERIES[i];
    return { group: "plain" as const, id: `P${n + 1}`, input: { query: b.query, filters: b.filters, noCache: true } };
  }),
  // Exactly what a CV match sends the service for each derived query (retrieve.ts), with no
  // visitor filters.
  ...CV_BENCH_QUERIES.map((c) => ({ group: "cv" as const, id: c.id, input: searchInput(c.query, undefined) })),
  ...GEO_BENCH_QUERIES.map((g) => ({ group: "geo" as const, id: g.id, input: { query: g.query, filters: g.filters, noCache: true } })),
  // Filters whose value few jobs carry (PR 5t, #184): R1 is the search the server answered 503 for. The
  // filters are passed directly, as Haiku would have derived them; no model call.
  ...RARE_FILTER_QUERIES.map((r) => ({ group: "rare" as const, id: r.id, input: { query: r.query, filters: r.filters, noCache: true } })),
];

/** The service's pool, read-only and with a 120 s statement limit. */
export function openBenchConnection(databaseUrl: string): DbHandle {
  return connectLikeService(databaseUrl, {
    statementTimeoutMs: BENCH_STATEMENT_TIMEOUT_MS,
    applicationName: BENCH_APPLICATION_NAME,
    readOnly: true,
  });
}

export const pct = (xs: readonly number[], p: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.max(0, Math.ceil(p * s.length) - 1)] ?? NaN;
};

export interface QueryTiming {
  totalMs: number;
  stages: readonly StageReading[];
  /** "reason detail" when the search fell back to words only. */
  degraded?: string;
  jobs: number;
}

/** `cv A1 2385ms: embed 310 · terms 40 · text 2000 · 20 jobs`: the service's stage line, labelled. */
export function formatQueryLine(q: Pick<LiveQuery, "group" | "id">, t: QueryTiming): string {
  // The service's own formatter, so a bench line reads exactly like the log line it explains.
  const stages = formatStageLine("ok", t.totalMs, t.stages).replace(/^search /, `${q.group} ${q.id} `);
  const fallback = t.degraded ? ` · TEXT ONLY (${t.degraded})` : "";
  return `${stages} · ${t.jobs} jobs${fallback}`;
}

const stat = (xs: readonly number[]) => `p50 ${Math.round(pct(xs, 0.5))} p95 ${Math.round(pct(xs, 0.95))} max ${Math.round(Math.max(...xs))}`;

/** `cv     n=15  total p50 … · text p50 …`: one group, totals and the text side, in ms. */
export function formatGroupSummary(group: string, totals: readonly number[], text: readonly number[]): string {
  return `${group.padEnd(6)} n=${totals.length}  total ${stat(totals)} · text ${stat(text)}`;
}

interface Run {
  q: LiveQuery;
  result: SearchResult;
  stages: StageReading[];
}

export async function runLiveBench(deps: { sql: Sql; embedder: QueryEmbedder | null; log: (line: string) => void }): Promise<void> {
  const { sql, embedder, log } = deps;
  let tokens = 0;
  const once = async (q: LiveQuery): Promise<Run> => {
    const clock = new StageClock();
    const result = await search({ sql, embedder, clock }, q.input);
    tokens += result.embedding.tokens;
    return { q, result, stages: clock.read() };
  };

  // A warm-up pass first, as --text does: a fresh container's first queries pay for catalog
  // lookups, which the long-running service paid long ago. The buffer cache is the database's and
  // shared with the service, so the pass also tells cold from warm: compare it with the timed one.
  const warmTotals: number[] = [];
  for (const q of LIVE_QUERIES) warmTotals.push((await once(q)).result.timings.total ?? NaN);
  const runs: Run[] = [];
  for (const q of LIVE_QUERIES) runs.push(await once(q));

  const first = runs[0]!.result;
  log(`## live search bench: ${first.corpus?.jobs ?? "?"} jobs, ${first.corpus?.chunks ?? "?"} chunks; embedder ${embedder ? "voyage" : "none (text only)"}; read-only, statement limit ${BENCH_STATEMENT_TIMEOUT_MS / 1000} s`);
  log(`warm-up pass: total ${stat(warmTotals)} ms (n=${warmTotals.length})`);
  log("");
  for (const r of runs) {
    const d = r.result.mode.degraded;
    log(
      formatQueryLine(r.q, {
        totalMs: r.result.timings.total ?? NaN,
        stages: r.stages,
        // No embedder at all is said once, in the header; a failed one is news on the line it hit.
        ...(d?.reason === "embedder-failed" ? { degraded: `${d.reason} ${d.detail}` } : {}),
        jobs: r.result.jobs.length,
      }),
    );
  }
  log("");
  log("ms per group, timed pass:");
  for (const group of ["plain", "cv", "geo", "rare"] as const) {
    const mine = runs.filter((r) => r.q.group === group);
    log(formatGroupSummary(group, mine.map((r) => r.result.timings.total ?? NaN), mine.map((r) => r.result.timings.text ?? 0)));
  }

  // The slowest location-filtered search, under the settings search() used for it: the text side
  // with the share of jobs passing the filters (planTiers), and the count stage. Issue #130.
  const slowest = runs.filter((r) => r.q.group === "geo").sort((a, b) => (b.result.timings.total ?? 0) - (a.result.timings.total ?? 0))[0]!;
  const now = new Date();
  const f = parseSearchRequest(slowest.q.input).request.filters;
  const counted = await countJobs(sql, f, now);
  const terms = await queryTerms(sql, slowest.result.query);
  const opts = counted.total > 0 ? { passFraction: counted.passing / counted.total } : {};
  log("");
  log(`### EXPLAIN (ANALYZE, BUFFERS), text side, slowest geo query ${slowest.q.id} (${counted.passing} of ${counted.total} jobs pass)`);
  for (const line of await explainTextTerms(sql, terms.kept, f, now, opts)) log(line);
  log("");
  log(`### EXPLAIN (ANALYZE, BUFFERS), count, ${slowest.q.id}`);
  for (const line of await explainCountJobs(sql, f, now)) log(line);
  log("");
  log(`Voyage tokens this run: ${tokens} (${runs.length * 2} searches)`);
}
