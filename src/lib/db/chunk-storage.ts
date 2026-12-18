// Where chunks' embeddings and tsvs are stored, and a fingerprint of the vectors. PR 1f (#68).
//
// Migration 0003 sets `chunks.embedding` to PLAIN and `chunks.tsv` to MAIN storage; 0004 (PR 1g)
// rewrites the table, which stores every row under those settings. These two reads are how the
// migration test and `pnpm toast:bench` check that.
//
// Every statement runs on `chunks` as the connection's search_path resolves it, so tests and the
// stand-in point it at their own schema.

import type { Sql } from "postgres";

export interface ChunksLayout {
  rows: number;
  /** Share (0-1) of rows whose embedding is stored out of line, in TOAST. */
  embeddingOutOfLine: number;
  /** The same for tsv. */
  tsvOutOfLine: number;
}

export interface EmbeddingFingerprint {
  rows: number;
  /** Order-independent: the sum of a hash of each (id, embedding). Equal before and after = no vector changed. */
  checksum: string;
}

export async function chunksLayout(sql: Sql): Promise<ChunksLayout> {
  const [r] = await sql<{ rows: string; emb: string | null; tsv: string | null }[]>`
    select count(*) as rows,
           avg((pg_column_toast_chunk_id(embedding) is not null)::int) as emb,
           avg((pg_column_toast_chunk_id(tsv) is not null)::int) as tsv
    from chunks`;
  return { rows: Number(r!.rows), embeddingOutOfLine: Number(r!.emb ?? 0), tsvOutOfLine: Number(r!.tsv ?? 0) };
}

/**
 * `as: "cut-to-256"` fingerprints what migration 0004 will store, computed from today's 512-d
 * values with the migration's own expression: run it before migrating, compare with a plain
 * fingerprint after.
 */
export async function embeddingFingerprint(sql: Sql, as: "stored" | "cut-to-256" = "stored"): Promise<EmbeddingFingerprint> {
  const value = as === "stored" ? sql`embedding::text` : sql`l2_normalize(subvector(embedding, 1, 256))::halfvec(256)::text`;
  // 15 hex digits of md5 per row fit a bigint; the sum is numeric, so 487k of them can't overflow.
  const [r] = await sql<{ rows: string; checksum: string | null }[]>`
    select count(*) as rows,
           sum(('x' || substr(md5(id::text || ':' || coalesce(${value}, 'null')), 1, 15))::bit(60)::bigint)::text as checksum
    from chunks`;
  return { rows: Number(r!.rows), checksum: r!.checksum ?? "0" };
}

