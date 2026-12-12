import { describe, expect, it } from "vitest";
import { chunkMarkdown } from "./chunk";
import { chunkStats } from "./chunk-stats";

describe("chunkStats", () => {
  it("is all zeros for no chunks", () => {
    expect(chunkStats([])).toEqual({ chunks: 0, minChars: 0, medianChars: 0, maxChars: 0, totalChars: 0, overlapChars: 0, overlapShare: 0 });
  });

  it("measures sizes, with the median of an even count as the mean of the middle two", () => {
    const s = chunkStats(["a", "bbb", "cc", "dddd"].map((text) => ({ heading: "h", text })));
    expect(s).toMatchObject({ chunks: 4, minChars: 1, medianChars: 2.5, maxChars: 4, totalChars: 10, overlapChars: 0 });
  });

  it("counts the paragraph the chunker repeated, and only inside one section", () => {
    const short = "Short one.";
    const long = (n: number) => `Paragraph ${n} ${"x".repeat(41)}.`;
    const chunks = chunkMarkdown(`# JD\n${long(1)}\n\n${short}\n\n${long(2)}\n\n${long(3)}`, { maxChars: 120, overlapChars: 40 });
    expect(chunks[1]!.text.startsWith(short)).toBe(true);
    const s = chunkStats(chunks);
    expect(s.overlapChars).toBe(short.length);
    expect(s.overlapShare).toBeCloseTo(short.length / s.totalChars);

    const otherSection = [{ heading: "A", text: "x\n\nsame" }, { heading: "B", text: "same\n\ny" }];
    expect(chunkStats(otherSection).overlapChars).toBe(0);
  });
});
