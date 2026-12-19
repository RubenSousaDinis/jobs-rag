// Newest reorders the search's own cards; it never adds or drops one (PRD 008, flow 3). PR 7f.

import { describe, expect, it } from "vitest";
import { orderCards } from "./order";

const card = (jobId: string, publishedAt: string | null) => ({ jobId, publishedAt });

describe("orderCards", () => {
  const cards = [
    card("a", "2026-06-01T00:00:00.000Z"),
    card("b", null),
    card("c", "2026-12-10T08:00:00.000Z"),
    card("d", "2026-09-15T00:00:00.000Z"),
  ];

  it("Most relevant keeps the search's order", () => {
    expect(orderCards(cards, "relevant").map((c) => c.jobId)).toEqual(["a", "b", "c", "d"]);
  });

  it("Newest puts the latest posted first and a card with no date last", () => {
    expect(orderCards(cards, "newest").map((c) => c.jobId)).toEqual(["c", "d", "a", "b"]);
  });

  it("Newest keeps relevance order between equal dates and between undated cards", () => {
    const same = "2026-11-01T00:00:00.000Z";
    const tied = [card("x", null), card("p", same), card("y", null), card("q", same), card("r", same)];
    expect(orderCards(tied, "newest").map((c) => c.jobId)).toEqual(["p", "q", "r", "x", "y"]);
  });

  it("returns a new array and leaves the search's untouched", () => {
    const copy = [...cards];
    orderCards(cards, "newest");
    expect(cards).toEqual(copy);
  });
});
