// The real gold set is well formed. PR 6b. No database: the labels are checked by labels.test.ts.

import { describe, expect, it } from "vitest";
import { MAX_QUERY_CHARS, parseSearchRequest } from "../src/lib/rag/filters";
import { GOLD_REAL } from "./gold-real";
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
});
