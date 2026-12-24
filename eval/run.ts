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
import { EMBEDDING_MODEL_LABEL, EMBEDDING_REQUEST_DIMENSIONS } from "../src/lib/embedding-config";
import { andFilters, parseSearchRequest } from "../src/lib/rag/filters";
import { decodeFixtureVectors, encodeFixtureVectors, fixtureVectorPaths, loadFixtureVectors, type VectorEntry } from "../src/lib/rag/fixture-vectors";
import { queryHash, type QueryEmbedder } from "../src/lib/rag/query-cache";
import { readCorpus } from "../src/lib/rag/corpus";
import { search, type SearchResult, type SearchVariant } from "../src/lib/rag/search";
import { loadFixtureCorpus } from "../src/lib/rag/test-support/corpus";
import { byAge, type AgeSplit } from "./by-age";
import type { GoldQuery } from "./gold-fixture";
import { assertSavable, parseResultRows, pooledMarkdownRow, RESULTS_JSON, type SavedRow } from "./results";
import {
  DEPTH,
  EXAMPLE_ID,
  K,
  MARKDOWN_HEADER,
  markdownRow,
  scoreQuery,
  summarise,
  type Card,
  type CorpusStats,
  type Mode,
  type QueryScore,
  type ResultRow,
  type SavedExample,
  type SavedQuery,
  type Summary,
} from "./score";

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

/**
 * The query file's two contents: one vector per query, keyed by `queryHash(query)`. Pure. The
 * vectors are Voyage's answers (EMBEDDING_REQUEST_DIMENSIONS), as query_cache keeps them: the file
 * replays the embedder, and embedQuery cuts them like any query (PR 1g).
 */
export function encodeQueryVectors(entries: readonly { query: string; vector: number[] }[], model = EMBEDDING_MODEL_LABEL) {
  return encodeFixtureVectors(entries.map((e) => ({ hash: queryHash(e.query, model), vector: e.vector })), model, EMBEDDING_REQUEST_DIMENSIONS);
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
    queryEntries = decodeFixtureVectors(bytes, manifest, model, EMBEDDING_REQUEST_DIMENSIONS);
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
  /** How many cards the search returned: the saved row's `returned`. */
  returned: number;
  /** The first K cards: for the per-query output (its first three) and the saved worked example. */
  top: { jobId: string; title: string; company: string; companyName: string; right: boolean }[];
  /** The posting dates of those cards, for the split by age (by-age.ts). */
  posted: (string | null)[];
}

export interface ModeRun {
  mode: Mode;
  queries: QueryRun[];
  summary: Summary;
}

/** A card as scoring sees it: its own job id, then its copies'. */
export const cardIds = (job: SearchResult["jobs"][number]): Card => [job.jobId, ...job.copies.map((c) => c.jobId).filter((id) => id !== job.jobId)];

/**
 * A returned card as the run keeps it. `right` is decided by `cardIds`, the same ids scoring uses,
 * so a card that carries an answer only through a collapsed copy is right in the saved example
 * exactly where its rank counts in `perQuery`: the page's strip and card list cannot disagree.
 */
export function topCard(job: SearchResult["jobs"][number], answers: readonly string[]): QueryRun["top"][number] {
  return {
    jobId: job.jobId,
    title: job.title,
    company: job.company.slug,
    companyName: job.company.name,
    right: cardIds(job).some((id) => answers.includes(id)),
  };
}

/**
 * Every gold query through `search()` in `mode`. Throws when the search ran another mode than asked
 * (no embedder, or the embedder failed): a "vector" row that was really text would be a lie.
 */
export async function runFixtureEval(sql: Sql, gold: readonly GoldQuery[], mode: Mode, embedder: QueryEmbedder | null, variant?: SearchVariant): Promise<ModeRun> {
  return runGoldEval(sql, gold, mode, embedder, { now: new Date(CORPUS_DATE), noCache: true, variant });
}

export interface RunOptions {
  /** The clock "posted within N days" is measured from: the corpus' own date, never today's. */
  now: Date;
  /** True on the fixture (vectors from a committed file); false on the snapshot, whose query vectors are in eval.query_cache. */
  noCache: boolean;
  /** An eval variant of the search (PR 6b); absent: the app's search. */
  variant?: SearchVariant;
  /** Score a gold query with no right answer as 0 instead of refusing it (the slim round, PR 6d). */
  allowNoAnswers?: boolean;
}

/** `runFixtureEval` for any corpus `sql` reads: the snapshot's runs go through here (PR 6b). */
export async function runGoldEval(sql: Sql, gold: readonly GoldQuery[], mode: Mode, embedder: QueryEmbedder | null, o: RunOptions): Promise<ModeRun> {
  const now = () => o.now;
  const queries: QueryRun[] = [];
  for (const q of gold) {
    const result = await search({ sql, embedder, now, variant: o.variant }, { query: q.query, filters: q.filters, mode, limit: DEPTH, noCache: o.noCache });
    if (result.mode.used !== mode) {
      throw new Error(`${q.id}: asked for ${mode}, search ran ${result.mode.used} (${result.mode.degraded?.reason ?? "?"}: ${result.mode.degraded?.detail ?? "?"})`);
    }
    queries.push({
      query: q,
      score: scoreQuery(q, result.jobs.map(cardIds), K, { allowNoAnswers: o.allowNoAnswers }),
      returned: result.jobs.length,
      top: result.jobs.slice(0, K).map((j) => topCard(j, q.answers)),
      posted: result.jobs.slice(0, K).map((j) => j.publishedAt),
    });
  }
  return { mode, queries, summary: summarise(queries.map((r) => r.score)) };
}

/** The saved row's `perQuery`: ids and ranks, in gold order. */
export function savedQueries(run: ModeRun): SavedQuery[] {
  return run.queries.map((r) => ({ id: r.query.id, ranks: [...r.score.ranks], returned: r.returned }));
}

/**
 * The saved row's `example`: the first k cards of query `id`, and its right answers outside them.
 * Only for the fixture corpus (results.ts refuses it elsewhere); `answers` gives an answer's title
 * and company when the search did not return it in the top k.
 */
export function savedExample(run: ModeRun, answers: ReadonlyMap<string, AnswerJob>, id = EXAMPLE_ID, k = K): SavedExample {
  const r = run.queries.find((x) => x.query.id === id);
  if (!r) throw new Error(`the worked example's query ${id} is not in the run`);
  const missing = r.query.answers.flatMap((jobId, i) => {
    const rank = r.score.ranks[i] ?? null;
    if (rank !== null && rank <= k) return [];
    const job = answers.get(jobId);
    if (!job) throw new Error(`${id}: answer ${jobId} is not in the corpus`);
    return [{ title: job.title, company: job.companyName, rank }];
  });
  return {
    id,
    cards: r.top.slice(0, k).map((c, i) => ({ rank: i + 1, title: c.title, company: c.companyName, right: c.right })),
    missing,
  };
}

/**
 * The saved row's `corpusStats`, counted in the database the run searched by the home page's own
 * query (`readCorpus`), so /eval and the home page cannot disagree. No `capturedOn`: the fixture
 * corpus was never frozen from a crawl.
 */
export async function fixtureCorpusStats(sql: Sql): Promise<CorpusStats> {
  const corpus = await readCorpus(sql);
  return { jobs: corpus.jobs, boards: corpus.companies };
}

/** Per filter-heavy query, the listed jobs that pass its filters, by the search's own SQL. */
export async function jobsPassingFilters(sql: Sql, q: GoldQuery): Promise<string[]> {
  const { request } = parseSearchRequest({ query: q.query, filters: q.filters });
  const rows = await sql<{ id: string }[]>`select j.id from jobs j where true ${andFilters(sql, request.filters, "j", "jobs", new Date(CORPUS_DATE))}`;
  return rows.map((r) => r.id).sort();
}

export interface AnswerJob {
  title: string;
  companySlug: string;
  /** As a search card names it: the company's name, or its slug before the first crawl names it. */
  companyName: string;
  /** When the ad was posted; null when the board gives no date. */
  publishedAt: Date | null;
}

/** `id → title and company` for the gold answers. */
export async function answerJobs(sql: Sql, gold: readonly GoldQuery[]): Promise<Map<string, AnswerJob>> {
  const ids = [...new Set(gold.flatMap((q) => q.answers))];
  const rows = await sql<{ id: string; company_slug: string; company_name: string | null; title: string; published_at: Date | string | null }[]>`
    select j.id, j.company_slug, c.name as company_name, j.title, j.published_at
    from jobs j join companies c on c.slug = j.company_slug
    where j.id = any(${ids}::uuid[])`;
  return new Map(rows.map((r) => [r.id, { title: r.title, companySlug: r.company_slug, companyName: r.company_name ?? r.company_slug, publishedAt: r.published_at === null ? null : new Date(r.published_at) }]));
}

/** `id → "slug · title"` for the per-query output. */
export function answerLabels(jobs: ReadonlyMap<string, AnswerJob>): Map<string, string> {
  return new Map([...jobs].map(([id, j]) => [id, `${j.companySlug} · ${j.title}`]));
}

/** The run's right answers and cards, split by the age of the ads (by-age.ts), at the corpus date. */
export function fixtureByAge(run: ModeRun, answers: ReadonlyMap<string, AnswerJob>): AgeSplit {
  return byAge(
    run.queries.map((r) => ({ answers: r.query.answers, ranks: r.score.ranks, posted: r.posted })),
    new Map([...answers].map(([id, j]) => [id, j.publishedAt])),
    new Date(CORPUS_DATE),
  );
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
      for (const [i, t] of top.slice(0, 3).entries()) {
        if (q.answers.includes(t.jobId)) continue;
        lines.push(`      got #${i + 1}: ${t.company} · ${t.title}`);
      }
    }
  }
  return lines;
}

export { RESULTS_JSON };
export const RESULTS_MD = path.join("docs", "eval-results.md");

/** docs/eval-results.md's line for a row: a pooled row has its own (pooledMarkdownRow). */
export const resultsMarkdownRow = (r: ResultRow): string => (r.pooled ? pooledMarkdownRow(r) : markdownRow(r));

/** The saved rows as they are in the file, unchecked; an absent file is no rows. */
async function readRawResults(file: string): Promise<unknown[]> {
  try {
    const data: unknown = JSON.parse(await readFile(file, "utf8"));
    if (!Array.isArray(data)) throw new Error(`${file}: expected an array of rows`);
    return data;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}

/** Reads and checks eval/results.json (results.ts); an absent file is no rows. */
export async function readResults(file = RESULTS_JSON): Promise<SavedRow[]> {
  return parseResultRows(await readRawResults(file), file);
}

/**
 * Appends rows to both results files; never rewrites an existing row. Refuses a row measured on
 * stand-in vectors (those prove the code path, never a ranking, and must not become history), and
 * any row `assertSavable` refuses, such as an `example` on a corpus other than the fixture.
 */
export async function appendResults(rows: readonly ResultRow[], files = { json: RESULTS_JSON, md: RESULTS_MD }): Promise<void> {
  for (const r of rows) if (/stand-in/i.test(r.vectors)) throw new Error("refusing to save a row measured on stand-in vectors");
  for (const r of rows) assertSavable(r);
  // The old rows are written back as they were read, not as the reader returns them: zod drops keys
  // it does not know, and a saved row is never edited. They are still checked, so nothing is ever
  // appended to a file the page could not read.
  const existing = await readRawResults(files.json);
  parseResultRows(existing, files.json);
  await writeFile(files.json, `${JSON.stringify([...existing, ...rows], null, 2)}\n`);
  const md = await readFile(files.md, "utf8").catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return `${MARKDOWN_HEADER}\n`;
    throw err;
  });
  await writeFile(files.md, `${md.endsWith("\n") ? md : `${md}\n`}${rows.map(resultsMarkdownRow).join("\n")}\n`);
}
