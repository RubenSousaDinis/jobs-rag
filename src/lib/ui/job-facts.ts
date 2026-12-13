// The job's facts passage: the one chunk this site writes itself (src/lib/rag/facts.ts), not the
// employer. PR 7, review round 1; handoff section 0, item 8.
//
// The card's serif quote promises "the ad said this", so it never quotes the facts. The test for a
// facts passage lives in src/lib/rag/facts.ts (the CV match uses it too) and is re-exported here.

import "server-only";
import type { JobCard } from "../rag/search-schema";
import { isFactsPassage } from "../rag/facts";

export { isFactsPassage };

type Passage = Pick<JobCard["bestChunk"], "section" | "text">;

export const FACTS_LABEL = "job facts, written by this site";
export const FACTS_ONLY = "Matched on this job’s facts (title, company, location, pay), not on a passage of the ad.";

/**
 * The passage the card quotes: the best one, or, when that is the facts, the first matched passage
 * that is not; null when the facts are the only match (or an older service sent no matchedChunks).
 */
export function quotedPassage(card: JobCard): Passage | null {
  if (!isFactsPassage(card, card.bestChunk)) return card.bestChunk;
  return (card.matchedChunks ?? []).find((c) => !isFactsPassage(card, c)) ?? null;
}
