// The real gold set is well formed. PR 6b. No database: the labels are checked by labels.test.ts.

import { describe, expect, it } from "vitest";
import { MAX_QUERY_CHARS, parseSearchRequest } from "../src/lib/rag/filters";
import { GOLD_REAL, SLIM_IDS, slimGold } from "./gold-real";
import { goldRealVersion, readLabels } from "./labels";

describe("real gold set", () => {
  it("has about 30 queries with unique ids, in all four groups of spec §10", () => {
    expect(GOLD_REAL.length).toBeGreaterThanOrEqual(28);
    expect(GOLD_REAL.length).toBeLessThanOrEqual(34);
    expect(new Set(GOLD_REAL.map((q) => q.id)).size).toBe(GOLD_REAL.length);
    const groups = new Map<string, number>();
    for (const q of GOLD_REAL) groups.set(q.group, (groups.get(q.group) ?? 0) + 1);
    expect(Object.fromEntries(groups)).toEqual({ meaning: 8, "exact-term": 11, filter: 6, cv: 6 });
  });

  it("keeps the CEO's four queries exactly as he wrote them", () => {
    expect(GOLD_REAL.filter((q) => q.source === "ceo").map((q) => q.query)).toEqual([
      "Remote backend engineer in Europe",
      "Remote Product engineer in Europe",
      "Remote Ruby Engineer",
      "Remote Full stack engineer Europe",
    ]);
  });

  it.each(GOLD_REAL.map((q) => [q.id, q] as const))("%s: search() accepts it as written, and it says what counts", (_id, q) => {
    expect(q.query.length).toBeLessThanOrEqual(MAX_QUERY_CHARS);
    const { dropped } = parseSearchRequest({ query: q.query, filters: q.filters });
    expect(dropped).toEqual([]);
    expect(q.filters !== undefined).toBe(q.group === "filter");
    expect(q.intent.length).toBeGreaterThan(20);
  });

  it("the committed labels belong to this version of the gold file", async () => {
    // A changed gold-real.ts must come with re-made labels (or an empty file for the new version).
    expect((await readLabels(GOLD_REAL)).goldVersion).toBe(goldRealVersion());
  });

  it("has a slim set of 15 for the first real row: all four groups, the CEO's four included", () => {
    // PRD 003 amendment and decision 2026-12-17: the first row rests on 15 questions.
    expect(SLIM_IDS).toEqual(["M01", "M02", "M03", "M04", "E01", "E08", "E09", "E10", "E11", "F01", "F02", "F03", "C01", "C02", "C03"]);
    const slim = slimGold();
    expect(slim.map((q) => q.id)).toEqual([...SLIM_IDS]);
    expect(new Set(slim.map((q) => q.group))).toEqual(new Set(["meaning", "exact-term", "filter", "cv"]));
    expect(slim.filter((q) => q.source === "ceo").map((q) => q.id)).toEqual(GOLD_REAL.filter((q) => q.source === "ceo").map((q) => q.id));
  });
});
