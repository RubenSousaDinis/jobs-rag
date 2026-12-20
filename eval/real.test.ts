// The snapshot run's two pure decisions (PR 6d): which labelled round the labels are for, and how a
// chunks column of one size is searched at another. No database.

import { describe, expect, it } from "vitest";
import { GOLD_REAL, SLIM_IDS } from "./gold-real";
import type { LabelsFile } from "./labels";
import { labelledRound, vectorVariantFor } from "./real";

const JOB = "00000000-0000-4000-8000-000000000001";
const labelsFor = (ids: readonly string[]): LabelsFile => ({ version: 1, goldVersion: "v", labels: ids.map((q) => ({ q, job: JOB, grade: 0 })) });

describe("labelledRound", () => {
  it("is the slim round when exactly the slim questions are labelled, in SLIM_IDS order", () => {
    const r = labelledRound(labelsFor(SLIM_IDS));
    expect(r.round).toBe("slim");
    expect(r.gold.map((q) => q.id)).toEqual([...SLIM_IDS]);
  });

  it("is the full round when every question is labelled", () => {
    const r = labelledRound(labelsFor(GOLD_REAL.map((q) => q.id)));
    expect(r.round).toBe("full");
    expect(r.gold).toHaveLength(GOLD_REAL.length);
  });

  it("falls back to the full round on a partial labelling, so the run names the unlabelled questions", () => {
    expect(labelledRound(labelsFor(SLIM_IDS.slice(1))).round).toBe("full");
    expect(labelledRound(labelsFor([...SLIM_IDS, "M05"])).round).toBe("full");
  });
});

describe("vectorVariantFor (column size, asked size)", () => {
  it("searches a 256-d column the app's way", () => {
    expect(vectorVariantFor(256, 256)).toBe("stored");
  });

  it("searches a 512-d column as stored at 512, and cut at query time at 256", () => {
    expect(vectorVariantFor(512, 512)).toBe("native-512");
    expect(vectorVariantFor(512, 256)).toBe("cut-256");
  });

  it("refuses what cannot be had: 512 from a column already cut to 256, or any other size", () => {
    expect(() => vectorVariantFor(256, 512)).toThrow(/256/);
    expect(() => vectorVariantFor(1024, 256)).toThrow(/1024/);
  });
});
