import { describe, expect, it } from "vitest";
import { failureLine, hopMode, positiveNumber, summarise, summaryLine } from "./measure-format";

describe("summarise", () => {
  it("odd count: the middle value; worst is the largest", () => {
    expect(summarise([30, 10, 20.4])).toEqual({ n: 3, median: 20, worst: 30 });
  });

  it("even count: the mean of the two middle values", () => {
    expect(summarise([10, 40, 20, 30])).toEqual({ n: 4, median: 25, worst: 40 });
  });

  it("empty: null, and the line says so", () => {
    expect(summarise([])).toBeNull();
    expect(summaryLine([])).toBe("no successful sample");
  });

  it("the line holds numbers only", () => {
    expect(summaryLine([41.2, 97.6, 40])).toBe("median 41 ms, worst 98 ms (n=3)");
  });
});

describe("failureLine", () => {
  it("counts kinds", () => {
    expect(failureLine([])).toBe("failed 0");
    expect(failureLine(["timeout", "unauthorized", "timeout"])).toBe("failed 3 (timeout 2, unauthorized 1)");
  });
});

describe("arguments", () => {
  it("positiveNumber: value, fallback, required, refused", () => {
    expect(positiveNumber(["--idle-minutes", "10"], "--idle-minutes")).toBe(10);
    expect(positiveNumber(["--idle-minutes", "0.1"], "--idle-minutes")).toBe(0.1);
    expect(positiveNumber([], "--samples", 5)).toBe(5);
    expect(() => positiveNumber([], "--idle-minutes")).toThrow(/required/);
    expect(() => positiveNumber(["--idle-minutes", "-1"], "--idle-minutes")).toThrow(/positive/);
    expect(() => positiveNumber(["--idle-minutes"], "--idle-minutes")).toThrow(/required/);
  });

  it("hopMode: text by default, hybrid on request, nothing else", () => {
    expect(hopMode([])).toBe("text");
    expect(hopMode(["--mode", "hybrid"])).toBe("hybrid");
    expect(() => hopMode(["--mode", "vector"])).toThrow(/text or hybrid/);
  });
});
