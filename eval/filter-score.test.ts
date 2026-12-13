// Filter scoring with hand-made parser outputs. PR 9a. No real numbers: none is saved.

import { describe, expect, it } from "vitest";
import type { Filters } from "../src/lib/rag/filters";
import { filterScoreTable, formatFilterTable, normaliseExpected, scoreFilters, SCORED_FIELDS } from "./filter-score";
import { GOLD_FIXTURE } from "./gold-fixture";

const filterQueries = GOLD_FIXTURE.filter((q) => q.filters);
const f = (over: Partial<Filters>): Filters => ({ ...normaliseExpected(undefined), ...over });

describe("scoreFilters", () => {
  it("a perfect parse matches every field, whatever the list order", () => {
    const m = scoreFilters({ workplace: ["remote"], seniority: ["intern", "junior"] }, f({ workplace: ["remote"], seniority: ["junior", "intern"] }));
    expect(Object.values(m).every(Boolean)).toBe(true);
  });

  it("a missing value, an extra value and an extra filter are each a miss on their own field only", () => {
    const m = scoreFilters(
      { workplace: ["remote"], regions: ["EU"], seniority: ["senior"], salaryMinEur: 120_000 },
      f({ workplace: ["remote"], regions: ["EU", "UK"], seniority: [], salaryMinEur: 120_000, postedWithinDays: 7 }),
    );
    expect(m).toEqual({
      workplace: true,
      countries: true,
      regions: false,
      functions: true,
      seniority: false,
      employmentTypes: true,
      companies: true,
      salaryMinEur: true,
      postedWithinDays: false,
    });
  });

  it("salary is exact: a floor off by one euro is a miss", () => {
    expect(scoreFilters({ salaryMinEur: 95_000 }, f({ salaryMinEur: 95_803 })).salaryMinEur).toBe(false);
  });
});

describe("filterScoreTable on the six filter-heavy gold queries, with hand-made outputs", () => {
  it("there are six, and the gold filters normalise without drops", () => {
    expect(filterQueries.map((q) => q.id)).toEqual(["F01", "F02", "F03", "F04", "F05", "F06"]);
  });

  it("perfect parses score 54 of 54; a fallback scores only the fields its gold leaves empty", () => {
    const perfect = filterScoreTable(filterQueries.map((q) => ({ id: q.id, expected: q.filters, parsed: normaliseExpected(q.filters) })));
    expect(perfect.matched).toBe(54);
    expect(perfect.total).toBe(54);

    const rows = filterQueries.map((q, i) => ({ id: q.id, expected: q.filters, parsed: i === 0 ? null : normaliseExpected(q.filters) }));
    const t = filterScoreTable(rows);
    // F01 sets workplace, regions, functions, seniority, salary: 5 misses when the parse fell back.
    expect(t.perQuery[0]).toMatchObject({ id: "F01", fallback: true, matched: 4 });
    expect(t.matched).toBe(49);
    expect(t.perField.workplace).toEqual({ matched: 5, total: 6 });
    expect(t.perField.countries).toEqual({ matched: 6, total: 6 });
  });

  it("formats a per-field table", () => {
    const t = filterScoreTable([{ id: "F05", expected: filterQueries[4]!.filters, parsed: f({ workplace: ["hybrid"], countries: ["DE"] }) }]);
    const md = formatFilterTable(t);
    expect(md.split("\n")).toHaveLength(2 + SCORED_FIELDS.length + 1);
    expect(md).toContain("| functions | 0 / 1 | 0.0% |");
    expect(md).toContain("| **All fields** | 8 / 9 | 88.9% |");
  });
});
