// From ranked chunks to job cards. PR 5; lesson 06. Pure: search.ts does the I/O.
//
// The unit of retrieval is a chunk; the unit of the answer is a job. The earlier project (vagas,
// PR 5) measured what happens when the two are confused: one job ad took ranks 1–3 of the top 5 for
// "card payments", and all three of its recall misses were questions with two right answers where
// one ad crowded out the other. So here both searches go deep (200 chunks each), RRF fuses the
// chunks, and only then are chunks grouped:
//
//   1. group by job: a job's score is its best chunk's fused score (spec §7; the alternative, the
//      sum of its top 3, is for the PR 6 eval to measure);
//   2. collapse copies: jobs sharing a `dedupe_key` (same company, title and description, posted in
//      several cities) become one card, scored by its best copy, listing every copy.

import { rrf } from "./fuse";

export interface ChunkHit {
  id: number;
  jobId: string;
  heading: string;
  text: string;
}

export interface FusedChunk extends ChunkHit {
  score: number;
  /** 1-based rank in the vector list, null when not in it. */
  vectorRank: number | null;
  /** 1-based rank in the text list, null when not in it. */
  textRank: number | null;
}

export interface JobHit {
  jobId: string;
  /** The best chunk's fused score. */
  score: number;
  best: FusedChunk;
  /** The job's best (lowest) chunk rank in each list, whichever chunk it was. */
  vectorRank: number | null;
  textRank: number | null;
  /** How many of the job's chunks are in either list. */
  chunksMatched: number;
  /** Every one of the job's chunks in either list, in fused order: `chunks[0]` is `best` (PR 5c). */
  chunks: FusedChunk[];
}

const minRank = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));

/**
 * RRF over the two chunk lists. Either may be empty (text-only mode, or no vectors yet).
 *
 * `byRareText` (PR 5g) is a third list: the text hits that contain one of the query's rare words,
 * in text order (search.ts, rareTextList). A chunk in it gets a second RRF term, as if a second
 * judge had ranked it; its rank there is not shown anywhere.
 */
export function fuseChunks(byVector: readonly ChunkHit[], byText: readonly ChunkHit[], byRareText: readonly ChunkHit[] = []): FusedChunk[] {
  const lists = byRareText.length ? [byVector, byText, byRareText] : [byVector, byText];
  return rrf(lists).map(({ item, score, ranks: [vectorRank, textRank] }) => ({
    ...item,
    score,
    vectorRank: vectorRank ?? null,
    textRank: textRank ?? null,
  }));
}

/** Jobs in fused order; each keeps its best chunk. */
export function groupByJob(fused: readonly FusedChunk[]): JobHit[] {
  const byJob = new Map<string, JobHit>();
  for (const chunk of fused) {
    const hit = byJob.get(chunk.jobId);
    if (!hit) {
      // `fused` is sorted best first, so the first chunk seen is the job's best.
      byJob.set(chunk.jobId, {
        jobId: chunk.jobId,
        score: chunk.score,
        best: chunk,
        vectorRank: chunk.vectorRank,
        textRank: chunk.textRank,
        chunksMatched: 1,
        chunks: [chunk],
      });
    } else {
      hit.vectorRank = minRank(hit.vectorRank, chunk.vectorRank);
      hit.textRank = minRank(hit.textRank, chunk.textRank);
      hit.chunksMatched++;
      hit.chunks.push(chunk);
    }
  }
  return [...byJob.values()];
}

/**
 * A job's matched passages for the card: the first `max` of its chunks in fused order, best first.
 * The job's `chunksMatched` stays the true count, so the page can say "5 shown of 9 matched".
 */
export function topChunks(hit: Pick<JobHit, "chunks">, max: number): FusedChunk[] {
  return hit.chunks.slice(0, max);
}

export interface Card<T> {
  /** The best-scoring copy. */
  hit: T;
  /** Every retrieved copy's job id, the card's own first. */
  retrievedCopies: string[];
}

/**
 * One card per `dedupe_key`, in the order of each key's best job. A job with no key (not found in
 * `dedupeKeyOf`) is its own card.
 */
export function collapseCopies<T extends { jobId: string }>(hits: readonly T[], dedupeKeyOf: ReadonlyMap<string, string>): Card<T>[] {
  const cards = new Map<string, Card<T>>();
  for (const hit of hits) {
    const key = dedupeKeyOf.get(hit.jobId) ?? `job:${hit.jobId}`;
    const card = cards.get(key);
    if (card) card.retrievedCopies.push(hit.jobId);
    else cards.set(key, { hit, retrievedCopies: [hit.jobId] });
  }
  return [...cards.values()];
}

/** The section part of a chunk heading: `Company — Title › Benefits › Remote` → `Benefits › Remote`. */
export function sectionOf(heading: string): string {
  const i = heading.indexOf(" › ");
  return i < 0 ? "" : heading.slice(i + 3);
}
