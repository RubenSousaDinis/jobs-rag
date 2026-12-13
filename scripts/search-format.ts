// Terminal formatting for `pnpm search` (scripts/search.ts), split out so it can be tested without a
// database. PR 5c.

import type { SearchResult } from "../src/lib/rag/search";

type Card = SearchResult["jobs"][number];

export const rank = (r: number | null) => (r === null ? "  -" : String(r).padStart(3));

const oneLine = (s: string, max: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/**
 * A card's matched passages, best first: rank in the vector list, rank in the text list, fused score,
 * section and the start of the text. The header line is the panel's "4 of 9 matched", and says so
 * when the service cut the list (MATCHED_CHUNKS_MAX).
 */
export function formatPassages(card: Card, width = 90): string[] {
  const shown = card.matchedChunks ?? [];
  const of = card.chunksTotal === undefined ? "" : ` of ${card.chunksTotal}`;
  const cut = shown.length < card.chunksMatched ? `, best ${shown.length} shown` : "";
  return [
    `        ${card.chunksMatched}${of} chunks matched${cut}   vec txt  score`,
    ...shown.map(
      (c, i) =>
        `        ${i === 0 ? "best" : "    "} ${rank(c.vectorRank)} ${rank(c.textRank)}  ${c.score.toFixed(4)}  ` +
        `[${c.section || "(no section)"}] ${oneLine(c.text, width)}`,
    ),
  ];
}
