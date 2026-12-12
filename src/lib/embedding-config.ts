// The embedding model and vector size, in one place. PR 1 (schema); lesson 03 explains the choice.
//
// Why one constant: spec §0 has an open storage conflict (Neon Free is 1 GB) that may move the
// dimension from 512 to 256 (or back to 1,024) once the pilot eval is measured. Changing it must be
// this one line plus a new migration that alters the `halfvec(N)` columns, nothing else.

/** Voyage model used for documents and queries (spec §6). */
export const EMBEDDING_MODEL = "voyage-4";

/** Output dimension requested from Voyage and stored as `halfvec(N)`. 512: storage, spec §14. */
export const EMBEDDING_DIMENSIONS = 512;

/**
 * Label stored in `chunks.model` and `query_cache.model`. A vector is only reusable for the same
 * model *and* dimension, so both go into the label (`voyage-4@512`).
 */
export const EMBEDDING_MODEL_LABEL = `${EMBEDDING_MODEL}@${EMBEDDING_DIMENSIONS}`;
