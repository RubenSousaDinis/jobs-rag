// The age split of `pnpm eval --corpus fixture` (PRD 008's relevance criterion, PR 5q). No database.

import { describe, expect, it } from "vitest";
import { byAge, formatByAge } from "./by-age";

const now = new Date("2026-12-10T00:00:00Z");
const posted = (days: number) => new Date(now.getTime() - days * 86_400_000);

describe("byAge", () => {
  const dates = new Map<string, Date | null>([
    ["new", posted(10)],
    ["edge", posted(180)],
    ["old", posted(181)],
    ["undated", null],
  ]);
  const queries = [
    { answers: ["new", "old"], ranks: [1, 6], posted: [posted(10).toISOString(), posted(300).toISOString()] },
    { answers: ["edge", "undated", "old"], ranks: [6, 5, 5], posted: [null] },
  ];

  it("counts right answers in the top 5 on each side of 180 days: exactly 180 is not old, and no date is not old", () => {
    const r = byAge(queries, dates, now);
    expect(r.recent).toEqual({ answers: 3, inTop: 2 });
    expect(r.old).toEqual({ answers: 2, inTop: 1 });
  });

  it("counts the old cards among the cards shown", () => {
    expect(byAge(queries, dates, now).cards).toEqual({ shown: 3, old: 1 });
  });

  it("an answer that was not returned is not in the top 5; one missing from the corpus fails loudly", () => {
    expect(byAge([{ answers: ["new"], ranks: [null], posted: [] }], dates, now).recent).toEqual({ answers: 1, inTop: 0 });
    expect(() => byAge([{ answers: ["gone"], ranks: [null], posted: [] }], dates, now)).toThrow(/gone/);
  });

  it("prints one line per number, with counts", () => {
    expect(formatByAge(byAge(queries, dates, now), 10)).toEqual([
      "right answers in the top 5: 3 of 5 (60.0%) · posted ≤ 180 days ago 2 of 3 · posted > 180 days ago 1 of 2",
      "cards posted > 180 days ago in the top 10s: 1 of 3",
    ]);
  });
});
