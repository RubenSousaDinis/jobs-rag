// The filter gold set is well formed: unique ids, both splits, and every expected filter survives the
// search's own validation unchanged (a label the search would drop could never be matched). PR 9b.

import { describe, expect, it } from "vitest";
import { MAX_QUERY_CHARS, parseSearchRequest } from "../src/lib/rag/filters";
import { normaliseExpected } from "./filter-score";
import { eur, GOLD_FILTERS } from "./gold-filters";

describe("filter gold set", () => {
  it("has 30 sentences with unique ids, 20 to tune and 10 held out", () => {
    expect(GOLD_FILTERS).toHaveLength(30);
    expect(new Set(GOLD_FILTERS.map((g) => g.id)).size).toBe(30);
    expect(GOLD_FILTERS.filter((g) => g.split === "tune")).toHaveLength(20);
    expect(GOLD_FILTERS.filter((g) => g.split === "held-out")).toHaveLength(10);
  });

  it.each(GOLD_FILTERS.map((g) => [g.id, g] as const))("%s: the search keeps every expected value", (_id, g) => {
    expect(g.sentence.length).toBeGreaterThan(0);
    expect(g.sentence.length).toBeLessThanOrEqual(MAX_QUERY_CHARS);
    const { dropped } = parseSearchRequest({ query: g.sentence, filters: g.expected });
    expect(dropped).toEqual([]);
    const f = normaliseExpected(g.expected);
    for (const [field, v] of Object.entries(g.expected)) {
      expect(f[field as keyof typeof f], field).toEqual(v);
    }
  });

  it("converts a stated floor with the normaliser's FX table", () => {
    expect(eur(55_000, "EUR")).toBe(55_000);
    expect(eur(250_000, "USD")).toBe(Math.round(250_000 / 1.082));
    expect(() => eur(1, "XXX")).toThrow(/no FX rate/);
  });
});
