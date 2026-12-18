// The embedding model and vector size, in one place. PR 1 (schema); lesson 03 explains the choice.
//
// Why one constant: spec §0 has an open storage conflict (Neon Free is 1 GB) that may move the
// dimension from 512 to 256 (or back to 1,024) once the pilot eval is measured. Changing it must be
// this one line plus a new migration that alters the `halfvec(N)` columns, nothing else.

/** Voyage model used for documents and queries (spec §6). */
export const EMBEDDING_MODEL = "voyage-4";

/**
 * Output dimension requested from Voyage, for documents and queries, and kept in `query_cache`.
 * Unchanged since PR 1, so every cached query and every chunk's `model` label stays valid.
 */
export const EMBEDDING_REQUEST_DIMENSIONS = 512;

/**
 * Dimension searched and stored in `chunks` as `halfvec(N)`: Voyage's 512-d output cut to its first
 * 256 values and renormalised (toStoredVector). PR 1g (#68): the read path at 512 (heap with the
 * vectors inline, HNSW, GIN, jobs) measured ~2.2 GB against the server's ~1.8 GB of buffers; at 256 it
 * is ~1.75 GB. Voyage documents that the first k values of its embeddings form a valid k-dimensional
 * embedding (flexible dimensions); it does not promise they equal `output_dimension: 256`, so
 * documents and queries are both cut the same way, here, and never requested at 256.
 */
export const EMBEDDING_DIMENSIONS = 256;

/**
 * Label stored in `chunks.model` and `query_cache.model`: the vector's source, model and requested
 * dimension (`voyage-4@512`). The stored dimension is derived from it by toStoredVector, so it is
 * not in the label: changing the label would mark every chunk as needing a new (paid) embedding.
 */
export const EMBEDDING_MODEL_LABEL = `${EMBEDDING_MODEL}@${EMBEDDING_REQUEST_DIMENSIONS}`;

/**
 * Voyage's vector as stored and searched: its first EMBEDDING_DIMENSIONS values, scaled back to
 * unit length (cosine needs no unit length, but HNSW's graph and pgvector's l2_normalize in
 * migration 0004 both work on unit vectors, so new rows match the migrated ones). The one place
 * documents and queries are cut, so the two can never differ.
 */
export function toStoredVector(v: readonly number[]): number[] {
  if (v.length < EMBEDDING_DIMENSIONS) throw new Error(`vector has ${v.length} dimensions, fewer than ${EMBEDDING_DIMENSIONS}`);
  const head = v.slice(0, EMBEDDING_DIMENSIONS);
  const norm = Math.hypot(...head);
  if (!Number.isFinite(norm) || norm === 0) throw new Error("vector's first dimensions have no length to normalise");
  return head.map((x) => x / norm);
}
