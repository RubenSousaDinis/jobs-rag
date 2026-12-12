import { describe, expect, it } from "vitest";
import { collapseCopies, fuseChunks, groupByJob, sectionOf, type ChunkHit } from "./group";

const chunk = (id: number, jobId: string): ChunkHit => ({ id, jobId, heading: `Acme — Role › S${id}`, text: `t${id}` });

describe("groupByJob", () => {
  it("keeps one entry per job, scored by its best chunk, in fused order", () => {
    // Job A owns vector ranks 1–3; job B is 4th by vector and 1st by text.
    const byVector = [chunk(1, "A"), chunk(2, "A"), chunk(3, "A"), chunk(4, "B")];
    const byText = [chunk(4, "B"), chunk(5, "C")];
    const jobs = groupByJob(fuseChunks(byVector, byText));
    expect(jobs.map((j) => j.jobId)).toEqual(["B", "A", "C"]);
    const a = jobs.find((j) => j.jobId === "A")!;
    expect(a.best.id).toBe(1);
    expect(a.chunksMatched).toBe(3);
    expect(a.score).toBeCloseTo(1 / 61);
  });

  it("reports the job's best rank in each list, even from different chunks", () => {
    const byVector = [chunk(1, "A"), chunk(2, "B")];
    const byText = [chunk(3, "B"), chunk(2, "B"), chunk(4, "A")];
    const b = groupByJob(fuseChunks(byVector, byText)).find((j) => j.jobId === "B")!;
    expect(b.best.id).toBe(2); // vector 2 + text 2 beats text 1 alone
    expect(b.vectorRank).toBe(2);
    expect(b.textRank).toBe(1); // from chunk 3, not the best chunk
    expect(b.best.textRank).toBe(2);
  });

  it("works with one side empty (text-only)", () => {
    const jobs = groupByJob(fuseChunks([], [chunk(1, "A"), chunk(2, "B")]));
    expect(jobs.map((j) => [j.jobId, j.vectorRank, j.textRank])).toEqual([
      ["A", null, 1],
      ["B", null, 2],
    ]);
  });
});

describe("collapseCopies", () => {
  it("turns copies sharing a dedupe_key into one card, at the best copy's place", () => {
    const hits = ["A1", "B", "A2", "A3", "C"].map((jobId) => ({ jobId }));
    const keys = new Map([
      ["A1", "k-a"],
      ["A2", "k-a"],
      ["A3", "k-a"],
      ["B", "k-b"],
      ["C", "k-c"],
    ]);
    const cards = collapseCopies(hits, keys);
    expect(cards.map((c) => c.hit.jobId)).toEqual(["A1", "B", "C"]);
    expect(cards[0]!.retrievedCopies).toEqual(["A1", "A2", "A3"]);
  });

  it("keeps a job with no known key as its own card", () => {
    expect(collapseCopies([{ jobId: "X" }, { jobId: "Y" }], new Map())).toHaveLength(2);
  });
});

describe("sectionOf", () => {
  it.each([
    ["Acme — Engineer › Requirements", "Requirements"],
    ["Acme — Engineer › Benefits › Remote", "Benefits › Remote"],
    ["Acme — Engineer", ""],
  ])("%s → %s", (heading, section) => {
    expect(sectionOf(heading)).toBe(section);
  });
});
