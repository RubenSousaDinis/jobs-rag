// Reciprocal Rank Fusion. PR 5; lesson 05. Ported unchanged from the earlier project (vagas,
// src/lib/rag/fuse.ts), with string ids accepted as well as numbers.
//
// Vector search returns cosine distances (lower is better); full-text search returns ts_rank_cd
// scores (higher is better, unbounded). The two numbers can't be added or compared. RRF ignores them
// and uses only the rank in each list:
//
//   score(chunk) = Σ over lists of 1 / (k + rank in that list)
//
// A chunk ranked 1st by one search and absent from the other scores 1/61; one ranked 3rd by both
// scores 2/63, more. Agreement between two different kinds of search beats a single strong opinion.
// k = 60 is the value from the original paper (Cormack et al., 2009); it flattens the curve so rank 1
// isn't worth much more than rank 5. vagas measured hybrid at 92% recall@5 against vector's 88%
// with it, and only after the MAX_DF rule (search.ts); not re-tuned here.
export const RRF_K = 60;

export type Fused<T> = { item: T; score: number; ranks: (number | null)[] };

export function rrf<T extends { id: number | string }>(lists: readonly (readonly T[])[], k = RRF_K): Fused<T>[] {
  const byId = new Map<number | string, Fused<T>>();
  lists.forEach((list, l) => {
    list.forEach((item, i) => {
      let entry = byId.get(item.id);
      if (!entry) {
        entry = { item, score: 0, ranks: lists.map(() => null) };
        byId.set(item.id, entry);
      }
      entry.ranks[l] = i + 1;
      entry.score += 1 / (k + i + 1);
    });
  });
  const best = (f: Fused<T>) => Math.min(...f.ranks.map((r) => r ?? Infinity));
  // Ties (same ranks in different lists) go to the better single rank, then the lower id, so the
  // same input always gives the same order.
  return [...byId.values()].sort(
    (a, b) => b.score - a.score || best(a) - best(b) || (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0),
  );
}
