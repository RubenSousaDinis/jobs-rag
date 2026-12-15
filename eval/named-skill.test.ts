import { describe, expect, it } from "vitest";
import { PRECISION_K, RECALL_K, SKILL_SERIES, scoreSkillQuery, summariseSkills, techPattern } from "./named-skill";

describe("the named-skill series", () => {
  it("has at least 15 queries over at least 10 technologies, with unique ids", () => {
    expect(SKILL_SERIES.length).toBeGreaterThanOrEqual(15);
    expect(new Set(SKILL_SERIES.map((q) => q.tech)).size).toBeGreaterThanOrEqual(10);
    expect(new Set(SKILL_SERIES.map((q) => q.id)).size).toBe(SKILL_SERIES.length);
  });

  it("puts the tech in every query's text", () => {
    for (const q of SKILL_SERIES) expect(q.query.split(" ")).toContain(q.tech);
  });
});

describe("techPattern", () => {
  it("matches the whole word only", () => {
    expect(techPattern("ruby")).toBe("\\mruby\\M");
  });

  it("refuses anything but a plain lowercase word, so nothing reaches the regex unescaped", () => {
    expect(() => techPattern("c++")).toThrow();
    expect(() => techPattern("Ruby")).toThrow();
    expect(() => techPattern("a|b")).toThrow();
  });
});

describe("scoreSkillQuery", () => {
  const rel = new Set(["a", "b", "c"]);

  it("counts relevant cards in the top 10 over 10, and in the top 20 over min(relevant, 20)", () => {
    const cards = ["x", "a", "y", "b", ...Array.from({ length: 10 }, (_, i) => `z${i}`), "c"];
    const s = scoreSkillQuery("S", cards, rel);
    expect(s.ranks).toEqual([2, 4, 15]);
    expect(s.precision).toBe(2 / PRECISION_K);
    expect(s.recall).toBe(1);
  });

  it("caps recall's denominator at 20 when more jobs are relevant", () => {
    const many = new Set(Array.from({ length: 50 }, (_, i) => `r${i}`));
    const s = scoreSkillQuery("S", Array.from({ length: 20 }, (_, i) => `r${i}`), many);
    expect(s.recall).toBe(1);
    expect(s.precision).toBe(1);
    expect(RECALL_K).toBe(20);
  });

  it("counts a card listed twice once, at its first rank", () => {
    const s = scoreSkillQuery("S", ["a", "a", "a"], rel);
    expect(s.ranks).toEqual([1]);
    expect(s.recall).toBeCloseTo(1 / 3);
  });

  it("refuses a query with no relevant job: a 0 would read as the search failing", () => {
    expect(() => scoreSkillQuery("S", ["a"], new Set())).toThrow(/no relevant/);
  });

  it("scores an empty result as 0, not an error", () => {
    expect(scoreSkillQuery("S", [], rel)).toMatchObject({ precision: 0, recall: 0, ranks: [] });
  });
});

describe("summariseSkills", () => {
  it("averages per query and counts queries with nothing relevant in the top 10", () => {
    const s = summariseSkills([
      { id: "1", relevant: 3, precision: 0.2, recall: 1, ranks: [1, 2] },
      { id: "2", relevant: 3, precision: 0, recall: 0, ranks: [] },
    ]);
    expect(s).toEqual({ queries: 2, precisionAtK: 0.1, recallAtK: 0.5, zeroAtK: 1 });
  });
});
