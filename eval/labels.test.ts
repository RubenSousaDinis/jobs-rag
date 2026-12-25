import { describe, expect, it } from "vitest";
import type { RealGoldQuery } from "./gold-real";
import { answersFromLabels, encodeLabels, labelsChange, parseLabels, type LabelsFile } from "./labels";

const gold: RealGoldQuery[] = [
  { id: "M01", group: "meaning", query: "a", intent: "x" },
  { id: "E01", group: "exact-term", query: "b", intent: "x" },
];
const J = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const file = (labels: LabelsFile["labels"], goldVersion = "v1"): LabelsFile => ({ version: 1, goldVersion, labels });

describe("labels", () => {
  it("round-trip through their committed form, sorted", () => {
    const f = file([{ q: "M01", job: J(2), grade: 2 }, { q: "E01", job: J(1), grade: 0 }]);
    const back = parseLabels(encodeLabels(f), gold);
    expect(back.labels.map((l) => l.q)).toEqual(["E01", "M01"]);
    expect(parseLabels(encodeLabels(file([])), gold).labels).toEqual([]);
  });

  it("refuse an unknown query, a bad grade and a job graded twice", () => {
    expect(() => parseLabels(JSON.stringify(file([{ q: "X9", job: J(1), grade: 1 }])), gold)).toThrow(/not in the gold set/);
    expect(() => parseLabels(JSON.stringify(file([{ q: "M01", job: J(1), grade: 3 as never }])), gold)).toThrow(/malformed/);
    expect(() => parseLabels(JSON.stringify(file([{ q: "M01", job: J(1), grade: 1 }, { q: "M01", job: J(1), grade: 2 }])), gold)).toThrow(/twice/);
  });

  it("with no labels yet, say so instead of scoring", () => {
    const s = answersFromLabels(file([]), gold, "v1");
    expect(s.ok).toBe(false);
    expect(!s.ok && s.reason).toMatch(/no labels yet/);
  });

  it("refuse labels made for another gold version, and a half-labelled set", () => {
    expect(answersFromLabels(file([{ q: "M01", job: J(1), grade: 2 }], "old"), gold, "v1").ok).toBe(false);
    const half = answersFromLabels(file([{ q: "M01", job: J(1), grade: 2 }]), gold, "v1");
    expect(!half.ok && half.reason).toMatch(/E01/);
  });

  it("a right answer is grade ≥ 1, or 2 when strict; a query with none is listed, not scored", () => {
    const f = file([
      { q: "M01", job: J(1), grade: 2 },
      { q: "M01", job: J(2), grade: 1 },
      { q: "M01", job: J(3), grade: 0 },
      { q: "E01", job: J(4), grade: 1 },
    ]);
    const loose = answersFromLabels(f, gold, "v1");
    const strict = answersFromLabels(f, gold, "v1", 2);
    expect(loose.ok && loose.answers.get("M01")).toEqual([J(1), J(2)]);
    expect(loose.ok && loose.noRelevant).toEqual([]);
    expect(strict.ok && strict.answers.get("M01")).toEqual([J(1)]);
    expect(strict.ok && strict.noRelevant).toEqual(["E01"]);
  });

  it("compare an export with the committed file: what was kept, added, lost or changed", () => {
    const old = [{ q: "M01", job: J(1), grade: 2 }, { q: "M01", job: J(2), grade: 1 }, { q: "E01", job: J(1), grade: 0 }] as const;
    const added = { q: "E01", job: J(5), grade: 1 } as const;
    expect(labelsChange(file([...old]), file([added, ...old]))).toEqual({ kept: 3, added: [added], lost: [], changed: [] });
    expect(labelsChange(file([...old]), file([{ ...old[0], grade: 0 }, old[1]]))).toEqual({
      kept: 1,
      added: [],
      lost: [old[2]],
      changed: [{ q: "M01", job: J(1), grade: 0 }],
    });
  });

  it("refuse to compare files made for different gold versions", () => {
    expect(() => labelsChange(file([], "v1"), file([], "v2"))).toThrow(/v2.*v1/);
  });
});
