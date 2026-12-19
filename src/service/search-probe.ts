// The search probe (PR 11e, #159): one real retrieval on the corpus, timed, for the search alarm.
//
// Twice live search crawled for hours unnoticed (12-17: corpus size; 12-19: the server swapped
// Postgres' cache out) while health said "ok": health only proves the database answers a select.
// This runs the statements a search spends its time in, through search()'s own functions (never a
// copy of their SQL): the terms lookup and the text side, alongside the vector side, as search()
// starts them. Unfiltered, HNSW path: what a plain query from the home page runs.
//
// The query vector is a stored chunk embedding, read once and kept in memory: no Voyage call, no
// LLM call, $0 a probe. It is a point in the corpus, so the HNSW walk finds its neighbours as it
// does for a real query; its own chunk comes first, which changes nothing about the cost.

import type { Sql } from "postgres";
import { parseSearchRequest } from "../lib/rag/filters";
import { termsAndCorpus, textSide, vectorSide } from "../lib/rag/search";

export interface SearchProbeResult {
  /** The whole retrieval, start to both sides done. */
  ms: number;
  /** The vector side; null when no chunk has a vector to search with (nothing was run). */
  vectorMs: number | null;
  /** The terms lookup and the text side after it, as search() chains them. */
  textMs: number;
  /** Chunks returned, both sides together. */
  rows: number;
}

// Synthetic and fixed, never echoed. Several words on purpose: the text side drops a word in more
// than MAX_DF of chunks, and on a large corpus a single common word would leave it nothing to run.
// Parsed as a request from the app would be, so the filters are exactly a plain search's defaults.
const PROBE = parseSearchRequest({ query: "backend engineer python remote" }).request;

/** A probe bound to `sql`, holding the stored vector it reads on first use (until it finds one). */
export function createSearchProbe(sql: Sql): () => Promise<SearchProbeResult> {
  let vector: number[] | null = null;

  async function storedVector(): Promise<number[] | null> {
    if (vector) return vector;
    // A sequential scan that stops at the first row with a vector: fast at any size. Not timed.
    const [row] = await sql<{ e: string }[]>`select embedding::text as e from chunks where embedding is not null limit 1`;
    if (row) vector = JSON.parse(row.e) as number[];
    return vector;
  }

  return async () => {
    const embedding = await storedVector();
    const now = new Date();
    const started = performance.now();
    const since = () => Math.round(performance.now() - started);
    const vectorRun = embedding
      ? vectorSide(sql, embedding, PROBE.filters, now, "hnsw").then((hits) => ({ hits: hits.length, ms: since() }))
      : Promise.resolve(null);
    const textRun = (async () => {
      const { terms } = await termsAndCorpus(sql, PROBE.query);
      // On a small corpus every word can be "common" and dropped; time the text side anyway.
      const words = terms.kept.length > 0 ? terms.kept : terms.dropped;
      const hits = await textSide(sql, words, PROBE.filters, now);
      return { hits: hits.length, ms: since() };
    })();
    // allSettled, then rethrow: a failed side must not leave the other's rejection unhandled.
    const [v, t] = await Promise.allSettled([vectorRun, textRun]);
    if (v.status === "rejected") throw v.reason;
    if (t.status === "rejected") throw t.reason;
    return { ms: since(), vectorMs: v.value?.ms ?? null, textMs: t.value.ms, rows: (v.value?.hits ?? 0) + t.value.hits };
  };
}
