// From ranked chunks to job cards. PR 5; lesson 06. Pure: search.ts does the I/O.
//
// The unit of retrieval is a chunk; the unit of the answer is a job. The earlier project (vagas,
// PR 5) measured what happens when the two are confused: one job ad took ranks 1–3 of the top 5 for
// "card payments", and all three of its recall misses were questions with two right answers where
// one ad crowded out the other. So here both searches go deep (200 chunks each), RRF fuses the
// chunks, and only then are chunks grouped:
//
//   1. group by job: a job's score is its best chunk's fused score (spec §7; the alternative, the
//      sum of its top 3, is `grouping: "top3-sum"`, for the PR 6b eval to measure);
//   2. collapse copies: jobs sharing a `dedupe_key` (same company, title and description, posted in
//      several cities) become one card, scored by its best copy, listing every copy.

import { rrf } from "./fuse";

/**
 * A ranked chunk: its id and job only. Heading and text are read after fusion, for the chunks the
 * cards show (search.ts, PR 5j): the 200 rows per side never need them, and each one read can be a
 * random TOAST read.
 */
export interface ChunkHit {
  id: number;
  jobId: string;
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

/**
 * How a job's score comes from its chunks. `best-chunk` (the default, spec §7): its best chunk's
 * fused score. `top3-sum` (PR 6b, an eval variant only): the sum of its best three chunks' scores,
 * so a job that matches in several passages can pass one that matches strongly in one. Which is
 * better is for the real gold set to say; nothing in the app asks for top3-sum.
 */
export type Grouping = "best-chunk" | "top3-sum";
export const GROUPINGS: readonly Grouping[] = ["best-chunk", "top3-sum"];

/** Chunks summed under `top3-sum`. */
export const TOP_N_SUM = 3;

/**
 * Jobs in fused order; each keeps its best chunk. Under `top3-sum` the jobs are re-sorted by the
 * sum of their first TOP_N_SUM chunks' scores; ties keep fused order (Array.prototype.sort is stable).
 */
export function groupByJob(fused: readonly FusedChunk[], grouping: Grouping = "best-chunk"): JobHit[] {
  const jobs = groupByBestChunk(fused);
  if (grouping === "best-chunk") return jobs;
  for (const j of jobs) j.score = j.chunks.slice(0, TOP_N_SUM).reduce((n, c) => n + c.score, 0);
  return jobs.sort((a, b) => b.score - a.score);
}

function groupByBestChunk(fused: readonly FusedChunk[]): JobHit[] {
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

/**
 * An ad posted more than this many days before the search's clock is stale (PRD 008, Flow 1): 12% of
 * the ads sampled in spec §13. Its card ranks lower in Most relevant order, so one near the end of the
 * list can drop off the results.
 */
export const STALE_AFTER_DAYS = 180;

/**
 * A stale card's score is multiplied by this to rank it (PR 5q). In RRF terms a stale card at rank r
 * of one list ties a fresh one at rank (60 + r) / 0.9 − 60: the 1st gives up about 7 places, the
 * 20th about 9. So it falls behind fresh cards of near-equal score and stays ahead of much weaker
 * ones. Chosen before the eval ran, by that arithmetic. It has a cost: on the fixture eval MRR fell from
 * 0.904 to 0.844 and top-5 answers from 51 to 50 of 57 (eval/results.json, rows 771bc2e and 0afa4a8),
 * which failed PRD 008's original bar (lesson 5q). A partition (every fresh card first) was the rejected alternative: it hides a stale
 * exact match behind any fresh word overlap.
 */
export const STALE_FACTOR = 0.9;

/** Posted more than STALE_AFTER_DAYS before `now`. No date is no evidence of age: not stale. */
export function isStale(publishedAt: Date | null | undefined, now: Date): boolean {
  return publishedAt != null && now.getTime() - publishedAt.getTime() > STALE_AFTER_DAYS * 86_400_000;
}

/**
 * Cards re-ordered with stale ones demoted. A card is stale when every retrieved copy has a date and
 * all are older than STALE_AFTER_DAYS: a copy posted recently in another city means the ad is live,
 * and a missing date is no evidence of age. The sort is stable, so fresh cards keep their order and
 * the cards' own scores are not changed (the card's note adds them up).
 */
export function demoteStale<T extends { score: number }>(
  cards: readonly Card<T>[],
  publishedAtOf: ReadonlyMap<string, Date | null>,
  now: Date,
  factor = STALE_FACTOR,
): Card<T>[] {
  const allStale = (c: Card<T>) => c.retrievedCopies.every((id) => isStale(publishedAtOf.get(id), now));
  return cards
    .map((card) => ({ card, rankScore: allStale(card) ? card.hit.score * factor : card.hit.score }))
    .sort((a, b) => b.rankScore - a.rankScore)
    .map(({ card }) => card);
}

/** The section part of a chunk heading: `Company — Title › Benefits › Remote` → `Benefits › Remote`. */
export function sectionOf(heading: string): string {
  const i = heading.indexOf(" › ");
  return i < 0 ? "" : heading.slice(i + 3);
}
