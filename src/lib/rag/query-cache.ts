// Query embeddings through the `query_cache` table. PR 5; lesson 05. Ported from the earlier
// project (vagas, src/lib/rag/query-cache.ts): a hit costs one indexed lookup instead of a Voyage
// call (~350 ms there, measured). Changed here:
//   - one query at a time, with the embedder passed in (no key is read here);
//   - the row may already exist holding only a parsed filter set (PR 9 shares the table), so a
//     miss fills `embedding` on that row instead of skipping it;
//   - `noCache` bypasses the table completely, read and write: nothing derived from a CV is stored
//     (spec §11);
//   - `created_at` is a date only (the column default), never a timestamp (spec §11).

import { createHash } from "node:crypto";
import type { Sql } from "postgres";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL_LABEL } from "../embedding-config";
import { embed, type EmbedOptions } from "./voyage";

/** One query's embedding (`input_type: "query"`), and the tokens it cost. */
export type QueryEmbedder = (text: string) => Promise<{ embedding: number[]; tokens: number }>;

/** Only whitespace is normalised. Lowercasing would merge "Go" (the language) with "go", and the model sees the difference. */
export function normaliseQuery(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** The cache key: the model label (model and dimension) and the normalised query. */
export function queryHash(text: string, model = EMBEDDING_MODEL_LABEL): string {
  return createHash("sha256").update(`${model}\0${normaliseQuery(text)}`).digest("hex");
}

export interface QueryEmbedding {
  embedding: number[];
  source: "cache" | "embedder";
  /** Voyage tokens spent: 0 on a cache hit. */
  tokens: number;
}

/** The pgvector text form, after checking every value is a finite number and the length is right. */
export function vectorLiteral(v: readonly number[]): string {
  if (v.length !== EMBEDDING_DIMENSIONS) throw new Error(`query embedding has ${v.length} dimensions, expected ${EMBEDDING_DIMENSIONS}`);
  for (const x of v) if (!Number.isFinite(x)) throw new Error("query embedding holds a non-finite value");
  return `[${v.join(",")}]`;
}

/**
 * The query's embedding: from the cache when present, else from `embedder` (and stored, unless
 * `noCache`). Throws what the embedder throws; the caller decides what a failure means (search.ts
 * degrades to text).
 */
export async function embedQuery(
  sql: Sql,
  embedder: QueryEmbedder,
  text: string,
  options: { noCache?: boolean; model?: string } = {},
): Promise<QueryEmbedding> {
  const normalised = normaliseQuery(text);
  const model = options.model ?? EMBEDDING_MODEL_LABEL;

  if (options.noCache) {
    const { embedding, tokens } = await embedder(normalised);
    vectorLiteral(embedding);
    return { embedding, source: "embedder", tokens };
  }

  const hash = queryHash(normalised, model);
  const [hit] = await sql<{ embedding: string }[]>`
    select embedding::text as embedding from query_cache where hash = ${hash} and embedding is not null`;
  if (hit) return { embedding: JSON.parse(hit.embedding) as number[], source: "cache", tokens: 0 };

  const { embedding, tokens } = await embedder(normalised);
  // Two requests asking the same new query at once both miss and both embed; the second write is a
  // no-op (same input, same vector). A row holding only a parse gets its embedding added.
  await sql`
    insert into query_cache (hash, model, text, embedding)
    values (${hash}, ${model}, ${normalised}, ${vectorLiteral(embedding)}::halfvec)
    on conflict (hash) do update set embedding = excluded.embedding where query_cache.embedding is null`;
  return { embedding, source: "embedder", tokens };
}

/** A `QueryEmbedder` over Voyage. Only constructed when a key is present; never in tests. */
export function voyageQueryEmbedder(options: EmbedOptions): QueryEmbedder {
  return async (text) => {
    const { embeddings, tokens } = await embed([text], "query", options);
    const embedding = embeddings[0];
    if (!embedding) throw new Error("Voyage returned no embedding for the query");
    return { embedding, tokens };
  };
}
