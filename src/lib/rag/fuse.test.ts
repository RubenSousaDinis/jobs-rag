// Ported from vagas (src/lib/rag/fuse.test.ts), unchanged but for the string-id case.
import { describe, expect, it } from "vitest";
import { rrf, RRF_K } from "./fuse";

const ids = (...xs: number[]) => xs.map((id) => ({ id }));

describe("rrf", () => {
  it("sums 1/(k + rank) over the lists", () => {
    const [top] = rrf([ids(1, 2), ids(2, 1)]);
    expect(top!.score).toBeCloseTo(1 / (RRF_K + 1) + 1 / (RRF_K + 2));
  });

  it("puts agreement above a single first place", () => {
    // 3 is first in one list only; 2 is second in both.
    const order = rrf([ids(3, 2), ids(4, 2)]).map((f) => f.item.id);
    expect(order[0]).toBe(2);
  });

  it("records each item's rank in each list, null when absent", () => {
    const fused = rrf([ids(1, 2), ids(2)]);
    expect(fused.find((f) => f.item.id === 1)!.ranks).toEqual([1, null]);
    expect(fused.find((f) => f.item.id === 2)!.ranks).toEqual([2, 1]);
  });

  it("breaks ties by best single rank, then by id", () => {
    // 5 and 6 each appear once at rank 1: same score, same best rank.
    expect(rrf([ids(6), ids(5)]).map((f) => f.item.id)).toEqual([5, 6]);
    // 1 and 3 are 1st and 3rd in opposite lists: same score, same best rank.
    // Both beat 2 (2nd twice): 1/61 + 1/63 > 2/62, barely.
    expect(rrf([ids(1, 2, 3), ids(3, 2, 1)]).map((f) => f.item.id)).toEqual([1, 3, 2]);
  });

  it("handles an empty list", () => {
    expect(rrf([ids(1), []]).map((f) => f.item.id)).toEqual([1]);
    expect(rrf([[], []])).toEqual([]);
  });

  it("accepts string ids", () => {
    expect(rrf([[{ id: "b" }], [{ id: "a" }]]).map((f) => f.item.id)).toEqual(["a", "b"]);
  });
});
