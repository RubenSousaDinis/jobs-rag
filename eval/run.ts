// Runs the fixture gold set through the production `search()`, in a throwaway database. PR 6a;
// lesson 07. Used by `pnpm eval --corpus fixture` (scripts/eval.ts) and the CI gate (run.test.ts).
//
// The database: the same kind the search tests use (src/lib/db/test-support/db.ts), a fresh
// `jobsrag_test_<prefix>_<hex>` database created next to the one DATABASE_URL names, migrated, filled
// from fixtures/corpus by the crawl's own code, and dropped afterwards. Never the `jobsrag` database,
// which holds the pilot: `assertThrowaway` checks the connected database by name before anything is
// written, and refuses any name outside that pattern.
//
// Vectors: vector and hybrid modes need two committed files that don't exist yet (PR 4c, 6b): the
// chunk vectors in fixtures/embeddings (fixture-vectors.ts) and the gold queries' vectors next to
// them. `prepareVectors` loads both, or says in one line why it can't; it never invents a vector.
// Seam for PR 6b: whoever has the Voyage key writes the query file with `encodeQueryVectors` (the
// same format and checks as the chunk file, keyed by `queryHash`).

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Sql } from "postgres";
import { CORPUS_DATE } from "../scripts/corpus/generate";
import { createTestDatabase, type TestDatabase } from "../src/lib/db/test-support/db";
import { EMBEDDING_MODEL_LABEL } from "../src/lib/embedding-config";
import { andFilters, parseSearchRequest } from "../src/lib/rag/filters";
import { decodeFixtureVectors, encodeFixtureVectors, fixtureVectorPaths, loadFixtureVectors, type VectorEntry } from "../src/lib/rag/fixture-vectors";
import { queryHash, type QueryEmbedder } from "../src/lib/rag/query-cache";
import { search, type SearchResult } from "../src/lib/rag/search";
import { loadFixtureCorpus } from "../src/lib/rag/test-support/corpus";
import type { GoldQuery } from "./gold-fixture";
import { DEPTH, MARKDOWN_HEADER, markdownRow, scoreQuery, summarise, type Card, type Mode, type QueryScore, type ResultRow, type Summary } from "./score";

export const GOLD_FIXTURE_FILE = path.join("eval", "gold-fixture.ts");
export const FIXTURE_EMBEDDINGS_DIR = path.join(process.cwd(), "fixtures", "embeddings");

/** Database names a run may write to: the test databases' pattern, and nothing else. */
const THROWAWAY = /^jobsrag_test_[a-z0-9_]+$/;

/** Null when `name` is a throwaway database; else why the run must not touch it. */
export function throwawayProblem(name: string | undefined): string | null {
  if (!name) return "no database name";
  if (name === "jobsrag") return "refusing to run the eval in the jobsrag database (it holds the pilot)";
  if (!THROWAWAY.test(name)) return `refusing to run the eval in database ${JSON.stringify(name)}: only jobsrag_test_* databases`;
  return null;
}

/** Throws unless the connection is to a throwaway database, by the server's own answer. */
export async function assertThrowaway(sql: Sql): Promise<string> {
  const [row] = await sql<{ name: string }[]>`select current_database() as name`;
  const problem = throwawayProblem(row?.name);
  if (problem) throw new Error(problem);
  return row!.name;
}

/** A fresh throwaway database holding the fixture corpus, checked before the first write. */
export async function fixtureDatabase(prefix = "eval"): Promise<TestDatabase> {
  const db = await createTestDatabase(prefix);
  try {
    await assertThrowaway(db.sql);
    await loadFixtureCorpus(db.sql);
    return db;
  } catch (err) {
    await db.drop();
    throw err;
  }
}

/** File names of the gold queries' vectors for a model label. */
export function queryVectorPaths(dir: string, model = EMBEDDING_MODEL_LABEL) {
  return {
    vectors: path.join(dir, `gold-fixture-queries.${model}.f16`),
    manifest: path.join(dir, `gold-fixture-queries.${model}.json`),
  };
}

/** The query file's two contents: one vector per query, keyed by `queryHash(query)`. Pure. */
export function encodeQueryVectors(entries: readonly { query: string; vector: number[] }[], model = EMBEDDING_MODEL_LABEL) {
  return encodeFixtureVectors(entries.map((e) => ({ hash: queryHash(e.query, model), vector: e.vector })), model);
}

export type VectorsReady =
  | { ok: true; embedder: QueryEmbedder; label: string; chunks: number }
  | { ok: false; reason: string };

/**
 * Loads the committed chunk vectors into `sql` and returns an embedder over the committed query
 * vectors. Not ok (with the reason, one line) when either file is absent. Throws when a file is
 * present but doesn't cover what the run needs: a partial vector side would score as a bad model.
 */
export async function prepareVectors(sql: Sql, gold: readonly GoldQuery[], dir = FIXTURE_EMBEDDINGS_DIR, model = EMBEDDING_MODEL_LABEL): Promise<VectorsReady> {
  const chunkFiles = fixtureVectorPaths(dir, model);
  const queryFiles = queryVectorPaths(dir, model);
  let queryEntries: VectorEntry[];
  let querySha: string;
  try {
    const [bytes, manifest] = await Promise.all([readFile(queryFiles.vectors), readFile(queryFiles.manifest, "utf8")]);
    queryEntries = decodeFixtureVectors(bytes, manifest, model);
    querySha = (JSON.parse(manifest) as { sha256: string }).sha256;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    const chunksExist = await readFile(chunkFiles.manifest).then(() => true, () => false);
    return {
      ok: false,
      reason: chunksExist
        ? `no gold query vectors (${path.relative(process.cwd(), queryFiles.manifest)})`
        : `no fixture vectors yet (${path.relative(process.cwd(), chunkFiles.manifest)}, PR 4c)`,
    };
  }
  const loaded = await loadFixtureVectors(sql, dir, model);
  if (!loaded.found) return { ok: false, reason: `no fixture vectors yet (${path.relative(process.cwd(), chunkFiles.manifest)}, PR 4c)` };
  const [row] = await sql<{ missing: number }[]>`select count(*)::int as missing from chunks where embedding is null`;
  const missing = row?.missing ?? 0;
  if (missing > 0) throw new Error(`${missing} chunks have no vector in ${chunkFiles.manifest}: the corpus changed, re-export the fixture vectors`);

  const byHash = new Map(queryEntries.map((e) => [e.hash, e.vector]));
  const absent = gold.filter((q) => !byHash.has(queryHash(q.query, model))).map((q) => q.id);
  if (absent.length) throw new Error(`no query vector for ${absent.join(", ")} in ${queryFiles.manifest}: re-embed the gold queries`);
  const embedder: QueryEmbedder = async (text) => {
    const v = byHash.get(queryHash(text, model));
    // search() turns this into a degraded text-only result, which runFixtureEval refuses to score.
    if (!v) throw new Error("query not in the committed query vectors");
    return { embedding: v, tokens: 0 };
  };
  const chunkSha = (JSON.parse(await readFile(chunkFiles.manifest, "utf8")) as { sha256: string }).sha256;
  return { ok: true, embedder, chunks: loaded.rows, label: `${model} chunks:${chunkSha.slice(0, 12)} queries:${querySha.slice(0, 12)}` };
}

export interface QueryRun {
  query: GoldQuery;
  score: QueryScore;
  /** The top cards, for the per-query output: title and company of each. */
  top: { jobId: string; title: string; company: string }[];
}

export interface ModeRun {
  mode: Mode;
  queries: QueryRun[];
  summary: Summary;
}

/** A card as scoring sees it: its own job id, then its copies'. */
export const cardIds = (job: SearchResult["jobs"][number]): Card => [job.jobId, ...job.copies.map((c) => c.jobId).filter((id) => id !== job.jobId)];

/**
 * Every gold query through `search()` in `mode`. Throws when the search ran another mode than asked
 * (no embedder, or the embedder failed): a "vector" row that was really text would be a lie.
 */
export async function runFixtureEval(sql: Sql, gold: readonly GoldQuery[], mode: Mode, embedder: QueryEmbedder | null): Promise<ModeRun> {
  const now = () => new Date(CORPUS_DATE);
  const queries: QueryRun[] = [];
  for (const q of gold) {
    const result = await search({ sql, embedder, now }, { query: q.query, filters: q.filters, mode, limit: DEPTH, noCache: true });
    if (result.mode.used !== mode) {
      throw new Error(`${q.id}: asked for ${mode}, search ran ${result.mode.used} (${result.mode.degraded?.reason ?? "?"}: ${result.mode.degraded?.detail ?? "?"})`);
    }
    queries.push({
      query: q,
      score: scoreQuery(q, result.jobs.map(cardIds)),
      top: result.jobs.slice(0, 3).map((j) => ({ jobId: j.jobId, title: j.title, company: j.company.slug })),
    });
  }
  return { mode, queries, summary: summarise(queries.map((r) => r.score)) };
}

/** Per filter-heavy query, the listed jobs that pass its filters, by the search's own SQL. */
export async function jobsPassingFilters(sql: Sql, q: GoldQuery): Promise<string[]> {
  const { request } = parseSearchRequest({ query: q.query, filters: q.filters });
  const rows = await sql<{ id: string }[]>`select j.id from jobs j where true ${andFilters(sql, request.filters, "j", "jobs", new Date(CORPUS_DATE))}`;
  return rows.map((r) => r.id).sort();
}

/** `id → "slug · title"` for the gold answers, for the per-query output. */
export async function answerLabels(sql: Sql, gold: readonly GoldQuery[]): Promise<Map<string, string>> {
  const ids = [...new Set(gold.flatMap((q) => q.answers))];
  const rows = await sql<{ id: string; company_slug: string; title: string }[]>`select id, company_slug, title from jobs where id = any(${ids}::uuid[])`;
  return new Map(rows.map((r) => [r.id, `${r.company_slug} · ${r.title}`]));
}

/** The per-query lines: the rank of each right answer, and what came first when one was missed. */
export function formatRun(run: ModeRun, labels: ReadonlyMap<string, string>, k: number): string[] {
  const lines: string[] = [];
  for (const { query: q, score, top } of run.queries) {
    const mark = score.recall === 1 ? "✓" : score.hit ? "~" : "✗";
    lines.push(`${mark} ${q.id} [${q.group}] ${q.query.length > 90 ? `${q.query.slice(0, 87)}...` : q.query}`);
    q.answers.forEach((id, i) => {
      const r = score.ranks[i] ?? null;
      const where = r === null ? `not in top ${k} (not in the ${DEPTH} returned)` : r <= k ? `rank ${r}` : `not in top ${k} (rank ${r})`;
      lines.push(`    ${where.padEnd(34)} ${labels.get(id) ?? id}`);
    });
    if (score.recall < 1) {
      for (const [i, t] of top.entries()) {
        if (q.answers.includes(t.jobId)) continue;
        lines.push(`      got #${i + 1}: ${t.company} · ${t.title}`);
      }
    }
  }
  return lines;
}

export const RESULTS_JSON = path.join("eval", "results.json");
export const RESULTS_MD = path.join("docs", "eval-results.md");

/** Reads eval/results.json; an absent file is no rows. */
export async function readResults(file = RESULTS_JSON): Promise<ResultRow[]> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as ResultRow[];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}

/**
 * Appends rows to both results files; never rewrites an existing row. Refuses a row measured on
 * stand-in vectors: those prove the code path, never a ranking, and must not become history.
 */
export async function appendResults(rows: readonly ResultRow[], files = { json: RESULTS_JSON, md: RESULTS_MD }): Promise<void> {
  for (const r of rows) if (/stand-in/i.test(r.vectors)) throw new Error("refusing to save a row measured on stand-in vectors");
  const existing = await readResults(files.json);
  await writeFile(files.json, `${JSON.stringify([...existing, ...rows], null, 2)}\n`);
  const md = await readFile(files.md, "utf8").catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return `${MARKDOWN_HEADER}\n`;
    throw err;
  });
  await writeFile(files.md, `${md.endsWith("\n") ? md : `${md}\n`}${rows.map(markdownRow).join("\n")}\n`);
}
