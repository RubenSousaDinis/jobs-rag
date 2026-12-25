// The real gold set against the frozen snapshot: query vectors from eval.query_cache, answers from
// the labels. PR 6b; lesson 06b. Used by `pnpm eval --corpus snapshot`, `pnpm eval:pool` and
// `pnpm eval:seed-queries`.
//
// Keyless by design: vector and hybrid need each gold query's vector, and those are embedded once
// (`pnpm eval:seed-queries`, the only command here that needs VOYAGE_API_KEY) into eval.query_cache.
// After that every command reads them from there. A query with no cached vector is never embedded
// on the side: `cacheOnlyEmbedder` throws, the search degrades to text, and the runner refuses a
// "hybrid" row that ran text.

import type { Sql } from "postgres";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL_LABEL, EMBEDDING_REQUEST_DIMENSIONS } from "../src/lib/embedding-config";
import { parseSearchRequest } from "../src/lib/rag/filters";
import { queryHash, type QueryEmbedder } from "../src/lib/rag/query-cache";
import type { GoldQuery } from "./gold-fixture";
import { cut256Expr, type VectorVariant } from "../src/lib/rag/search";
import { GOLD_REAL, slimGold, SLIM_IDS, type RealGoldQuery } from "./gold-real";
import type { LabelsFile } from "./labels";
import type { CorpusStats } from "./score";

/** The text `search()` embeds for a gold query: the request's query after validation (filters.ts). */
export function searchedText(q: Pick<RealGoldQuery, "query" | "filters">): string {
  return parseSearchRequest({ query: q.query, filters: q.filters }).request.query;
}

/** Gold queries with no vector in the snapshot's query cache, by id. */
export async function missingQueryVectors(sql: Sql, gold: readonly RealGoldQuery[], model = EMBEDDING_MODEL_LABEL): Promise<string[]> {
  const hashes = gold.map((q) => queryHash(searchedText(q), model));
  const rows = await sql<{ hash: string }[]>`
    select hash from eval.query_cache where hash = any(${hashes}::text[]) and embedding is not null`;
  const have = new Set(rows.map((r) => r.hash));
  return gold.filter((_, i) => !have.has(hashes[i]!)).map((q) => q.id);
}

/** A cache miss on the snapshot: the query was never seeded. */
export class NotSeededError extends Error {
  constructor() {
    super("query vector not in eval.query_cache: run pnpm eval:seed-queries");
    this.name = "NotSeededError";
  }
}

/**
 * The embedder the snapshot runs pass to `search()`: `embedQuery` looks in the cache first and only
 * calls this on a miss, so with a seeded cache it is never called; without one it throws instead of
 * reaching for Voyage.
 */
export const cacheOnlyEmbedder: QueryEmbedder = async () => {
  throw new NotSeededError();
};

/** The snapshot's clock: midday UTC on the day it was captured, so "posted within N days" never moves. */
export const snapshotNow = (capturedOn: string) => new Date(`${capturedOn}T12:00:00Z`);

/**
 * Which labelling round the labels are for (PR 6d): the slim round (PR 6c, hybrid's top 5 of the 15
 * SLIM_IDS) when exactly its questions are labelled, else the full gold set, where answersFromLabels
 * names any question still unlabelled.
 */
export function labelledRound(labels: LabelsFile, gold: readonly RealGoldQuery[] = GOLD_REAL): { round: "full" | "slim"; gold: RealGoldQuery[] } {
  const labelled = new Set(labels.labels.map((l) => l.q));
  if (gold.every((q) => labelled.has(q.id))) return { round: "full", gold: [...gold] };
  const slim = new Set(SLIM_IDS);
  if (SLIM_IDS.every((id) => labelled.has(id)) && [...labelled].every((id) => slim.has(id))) return { round: "slim", gold: slimGold(gold) };
  return { round: "full", gold: [...gold] };
}

/**
 * How a chunks column holding `column` values is searched at `asked` (PR 6d, search.ts VectorVariant).
 * The pilot's eval.chunks holds 512 (it never ran migration 0004); a migrated one holds 256.
 */
export function vectorVariantFor(column: number, asked: number): VectorVariant {
  if (column === EMBEDDING_DIMENSIONS && asked === EMBEDDING_DIMENSIONS) return "stored";
  if (column === EMBEDDING_REQUEST_DIMENSIONS && asked === EMBEDDING_REQUEST_DIMENSIONS) return "native-512";
  if (column === EMBEDDING_REQUEST_DIMENSIONS && asked === EMBEDDING_DIMENSIONS) return "cut-256";
  throw new Error(`cannot search eval.chunks' ${column}-d vectors at ${asked} dimensions (only ${EMBEDDING_REQUEST_DIMENSIONS} as stored, or ${EMBEDDING_DIMENSIONS} cut from ${EMBEDDING_REQUEST_DIMENSIONS} or stored at ${EMBEDDING_DIMENSIONS})`);
}

/** The size of eval.chunks' vectors, by the column's declared type (halfvec(N)). */
export async function chunkVectorDimensions(sql: Sql): Promise<number> {
  const [row] = await sql<{ t: string }[]>`
    select format_type(atttypid, atttypmod) as t from pg_attribute where attrelid = 'eval.chunks'::regclass and attname = 'embedding'`;
  const m = /\((\d+)\)/.exec(row?.t ?? "");
  if (!m) throw new Error(`eval.chunks.embedding has no declared size (${row?.t ?? "missing"})`);
  return Number(m[1]);
}

export const CUT_256_INDEX = "eval_chunks_embedding_cut256_hnsw_idx";

/** Whether schema eval has the index the 256-d cut is searched through (ensureCut256Index). Read-only. */
export async function hasCut256Index(sql: Sql): Promise<boolean> {
  const [have] = await sql<{ n: number }[]>`select count(*)::int as n from pg_indexes where schemaname = 'eval' and indexname = ${CUT_256_INDEX}`;
  return have!.n > 0;
}

/**
 * An HNSW index on migration 0004's cut of eval.chunks' 512-d vectors, so a cut-256 run walks a
 * graph the way the deployed search walks its 256-d column, instead of scanning every chunk.
 * Additive and eval-only: the 512-d vectors and their own index are untouched, and `drop index
 * eval.eval_chunks_embedding_cut256_hnsw_idx` removes it. True when it was built by this call.
 */
export async function ensureCut256Index(sql: Sql): Promise<boolean> {
  if (await hasCut256Index(sql)) return false;
  await sql.unsafe(`create index ${CUT_256_INDEX} on eval.chunks using hnsw ((${cut256Expr("embedding")}) halfvec_cosine_ops)`);
  return true;
}

/**
 * The labelled answers as the scorer wants them: one job id per `dedupe_key` (copies collapse into
 * one card, and a card counts once; score.ts), for the queries with at least one right answer, and,
 * with `keepUnanswered`, the others with no answer (the slim round scores them as 0: pooledMetrics).
 */
export async function scorableGold(
  sql: Sql,
  gold: readonly RealGoldQuery[],
  answers: ReadonlyMap<string, string[]>,
  keepUnanswered = false,
): Promise<GoldQuery[]> {
  const ids = [...new Set([...answers.values()].flat())];
  const rows = await sql<{ id: string; dedupe_key: string }[]>`select id, dedupe_key from eval.jobs where id = any(${ids}::uuid[])`;
  const keyOf = new Map(rows.map((r) => [r.id, r.dedupe_key]));
  const absent = ids.filter((id) => !keyOf.has(id));
  if (absent.length) throw new Error(`${absent.length} labelled jobs are not in the snapshot (${absent.slice(0, 3).join(", ")}…): labels for another snapshot?`);
  const out: GoldQuery[] = [];
  for (const q of gold) {
    const right = answers.get(q.id);
    if (!right) {
      if (keepUnanswered) out.push({ id: q.id, group: q.group, query: q.query, ...(q.filters ? { filters: q.filters } : {}), answers: [] });
      continue;
    }
    const seen = new Set<string>();
    const one = right.filter((id) => {
      const k = keyOf.get(id)!;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    out.push({ id: q.id, group: q.group, query: q.query, ...(q.filters ? { filters: q.filters } : {}), answers: one });
  }
  return out;
}

/** The snapshot's counts for a saved row, by the home page's rules (companies = boards with a job). */
export async function snapshotCorpusStats(sql: Sql, capturedOn: string): Promise<CorpusStats> {
  const [row] = await sql<{ jobs: number; boards: number }[]>`
    select count(*)::int as jobs, count(distinct company_slug)::int as boards from eval.jobs`;
  return { jobs: row!.jobs, boards: row!.boards, capturedOn };
}

/**
 * Per query, the cards in a run's top `k` with no label on any copy of their ad: the pool's bias made
 * visible. Variant runs pool only their top 5 (eval/pool.ts), so their ranks 6–10 can hold jobs no
 * one judged, which score as not relevant. A run with many unjudged cards is under-scored by them.
 */
export async function unjudgedInTop(
  sql: Sql,
  queries: readonly { query: { id: string }; top: readonly { jobId: string }[] }[],
  labels: readonly { q: string; job: string }[],
  k: number,
): Promise<{ cards: number; unjudged: number; byQuery: Map<string, number> }> {
  const ids = [...new Set([...queries.flatMap((r) => r.top.slice(0, k).map((t) => t.jobId)), ...labels.map((l) => l.job)])];
  const rows = await sql<{ id: string; dedupe_key: string }[]>`select id, dedupe_key from eval.jobs where id = any(${ids}::uuid[])`;
  const keyOf = new Map(rows.map((r) => [r.id, r.dedupe_key]));
  const judged = new Set(labels.map((l) => `${l.q} ${keyOf.get(l.job) ?? l.job}`));
  let cards = 0;
  let unjudged = 0;
  const byQuery = new Map<string, number>();
  for (const r of queries) {
    let here = 0;
    for (const t of r.top.slice(0, k)) {
      cards++;
      if (!judged.has(`${r.query.id} ${keyOf.get(t.jobId) ?? t.jobId}`)) here++;
    }
    unjudged += here;
    byQuery.set(r.query.id, here);
  }
  return { cards, unjudged, byQuery };
}
