import { describe, expect, it } from "vitest";
import { collapseCopies, fuseChunks, groupByJob, sectionOf, topChunks, type ChunkHit } from "./group";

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

  it("keeps every matched chunk of a job, best first, with each chunk's own ranks", () => {
    // Job A: chunk 3 is 1st by text and 3rd by vector, so it beats chunk 1 (1st by vector alone).
    const byVector = [chunk(1, "A"), chunk(2, "B"), chunk(3, "A"), chunk(4, "A")];
    const byText = [chunk(3, "A"), chunk(5, "A")];
    const a = groupByJob(fuseChunks(byVector, byText)).find((j) => j.jobId === "A")!;
    expect(a.chunks.map((c) => c.id)).toEqual([3, 1, 5, 4]);
    expect(a.chunks[0]).toBe(a.best);
    expect(a.chunks.map((c) => [c.vectorRank, c.textRank])).toEqual([
      [3, 1],
      [1, null],
      [null, 2],
      [4, null],
    ]);
    expect(a.chunksMatched).toBe(a.chunks.length);
    const scores = a.chunks.map((c) => c.score);
    expect(scores).toEqual([...scores].sort((x, y) => y - x));
  });

  it("works with one side empty (text-only)", () => {
    const jobs = groupByJob(fuseChunks([], [chunk(1, "A"), chunk(2, "B")]));
    expect(jobs.map((j) => [j.jobId, j.vectorRank, j.textRank])).toEqual([
      ["A", null, 1],
      ["B", null, 2],
    ]);
  });
});

describe("topChunks", () => {
  it("cuts the list at max, keeping the best-first order", () => {
    const hit = groupByJob(fuseChunks([1, 2, 3, 4, 5, 6, 7].map((id) => chunk(id, "A")), []))[0]!;
    expect(topChunks(hit, 5).map((c) => c.id)).toEqual([1, 2, 3, 4, 5]);
    expect(topChunks(hit, 10)).toHaveLength(7);
    expect(hit.chunksMatched).toBe(7);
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

describe("fuseChunks with a third list (PR 5g)", () => {
  it("a rare-word chunk at text rank 1 overtakes a vector-favoured chunk with a weak text match", () => {
    // Chunk 1: vector rank 1, text rank 30 ("backend"). Chunk 2: text rank 1 ("ruby"), no vector rank.
    const filler = Array.from({ length: 28 }, (_, i) => chunk(100 + i, `F${i}`));
    const byVector = [chunk(1, "V")];
    const byText = [chunk(2, "R"), ...filler, chunk(1, "V")];
    expect(groupByJob(fuseChunks(byVector, byText))[0]!.jobId).toBe("V");
    const jobs = groupByJob(fuseChunks(byVector, byText, [chunk(2, "R")]));
    expect(jobs[0]!.jobId).toBe("R");
    expect(jobs[0]!.score).toBeCloseTo(2 / 61, 12);
    // The third list's rank is in the score only: the ranks shown stay the vector and text ones.
    expect(jobs[0]!.best).toMatchObject({ vectorRank: null, textRank: 1 });
  });

  it("an empty third list changes nothing", () => {
    const byVector = [chunk(1, "A"), chunk(2, "B")];
    const byText = [chunk(2, "B"), chunk(3, "C")];
    expect(fuseChunks(byVector, byText, [])).toEqual(fuseChunks(byVector, byText));
  });
});


describe("groupByJob, top3-sum (PR 6b variant)", () => {
  it("scores a job by its best three chunks and can pass a job with one better chunk", () => {
    // A: vector 1 alone. B: vector 2, 3 and 4. Best chunk: A first. Sum of top 3: B first.
    const byVector = [chunk(1, "A"), chunk(2, "B"), chunk(3, "B"), chunk(4, "B")];
    const best = groupByJob(fuseChunks(byVector, []));
    expect(best.map((j) => j.jobId)).toEqual(["A", "B"]);
    const sum = groupByJob(fuseChunks(byVector, []), "top3-sum");
    expect(sum.map((j) => j.jobId)).toEqual(["B", "A"]);
    expect(sum[0]!.score).toBeCloseTo(1 / 62 + 1 / 63 + 1 / 64);
    expect(sum[0]!.best.id).toBe(2);
  });

  it("sums at most three chunks", () => {
    const hit = groupByJob(fuseChunks([1, 2, 3, 4, 5].map((id) => chunk(id, "A")), []), "top3-sum")[0]!;
    expect(hit.score).toBeCloseTo(1 / 61 + 1 / 62 + 1 / 63);
    expect(hit.chunksMatched).toBe(5);
  });

  it("keeps fused order on a tie", () => {
    const sum = groupByJob(fuseChunks([chunk(1, "A")], [chunk(2, "B")]), "top3-sum");
    expect(sum.map((j) => j.jobId)).toEqual(["A", "B"]);
  });
});
