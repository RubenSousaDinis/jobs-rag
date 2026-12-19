// The order the results page shows the search's cards in (PRD 008, flow 3). PR 7f.
//
// Newest is a view of the same relevant set, applied after search(): it never asks the service for
// other jobs, so it cannot bring in an off-topic one. Ranking itself stays in src/lib/rag/.
// Pure: the address and the page both use it.

export type SortOrder = "relevant" | "newest";

/** A copy of the cards; Newest by `publishedAt`, newest first, undated last, ties in relevance order. */
export function orderCards<T extends { publishedAt: string | null }>(cards: readonly T[], sort: SortOrder): T[] {
  if (sort === "relevant") return [...cards];
  const time = (c: T) => (c.publishedAt === null ? Number.NEGATIVE_INFINITY : Date.parse(c.publishedAt));
  // Array.prototype.sort is stable (ES2019), so equal dates keep the search's order.
  return [...cards].sort((a, b) => {
    const ta = time(a);
    const tb = time(b);
    return ta === tb ? 0 : tb > ta ? 1 : -1;
  });
}
