// The job's facts passage: the one chunk this site writes itself (src/lib/rag/facts.ts), not the
// employer. PR 7, review round 1; handoff section 0, item 8.
//
// The card's serif quote promises "the ad said this", so it never quotes the facts. A passage is the
// facts when its section is FACTS_SECTION and its text opens with the first sentence factsText
// writes for this card. Both, because an ad can have its own heading called "Facts".

import "server-only";
import type { JobCard } from "../rag/search-schema";
import { FACTS_SECTION, factsText } from "../rag/facts";

type Passage = Pick<JobCard["bestChunk"], "section" | "text">;

export const FACTS_LABEL = "job facts, written by this site";
export const FACTS_ONLY = "Matched on this job’s facts (title, company, location, pay), not on a passage of the ad.";

export function isFactsPassage(card: Pick<JobCard, "title" | "company">, passage: Passage): boolean {
  if (passage.section !== FACTS_SECTION) return false;
  // With only title and company, factsText writes exactly its opening sentence.
  return passage.text.startsWith(factsText({ title: card.title, company: card.company.name }));
}

/**
 * The passage the card quotes: the best one, or, when that is the facts, the first matched passage
 * that is not; null when the facts are the only match (or an older service sent no matchedChunks).
 */
export function quotedPassage(card: JobCard): Passage | null {
  if (!isFactsPassage(card, card.bestChunk)) return card.bestChunk;
  return (card.matchedChunks ?? []).find((c) => !isFactsPassage(card, c)) ?? null;
}
