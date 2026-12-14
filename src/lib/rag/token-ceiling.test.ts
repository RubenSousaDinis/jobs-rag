// The token ceiling's parsing and arithmetic. PR 11a.

import { describe, expect, it } from "vitest";
import { capUnderCeiling, CeilingConfigError, describeCeiling, parseCeiling } from "./token-ceiling";

describe("parseCeiling", () => {
  it("is required: unset or blank refuses, and the message says the sum is a lower bound", () => {
    for (const env of [{}, { VOYAGE_TOKEN_CEILING: "" }, { VOYAGE_TOKEN_CEILING: "  " }]) {
      expect(() => parseCeiling(env)).toThrow(CeilingConfigError);
    }
    expect(() => parseCeiling({})).toThrow(/VOYAGE_TOKEN_CEILING is not set/);
    expect(() => parseCeiling({})).toThrow(/lower bound/);
    expect(() => parseCeiling({})).toThrow(/query embeddings and runs on other databases/);
  });

  it("takes a positive integer, underscores allowed", () => {
    expect(parseCeiling({ VOYAGE_TOKEN_CEILING: "150_000_000" })).toBe(150_000_000);
    expect(parseCeiling({ VOYAGE_TOKEN_CEILING: " 42 " })).toBe(42);
  });

  it("refuses zero, negatives, fractions, words and unsafe integers", () => {
    for (const v of ["0", "-5", "1.5", "lots", "1e3x", "9007199254740993"]) {
      expect(() => parseCeiling({ VOYAGE_TOKEN_CEILING: v }), v).toThrow(/positive integer/);
    }
  });
});

describe("capUnderCeiling", () => {
  it("leaves the run's cap alone when the ceiling has room for all of it", () => {
    expect(capUnderCeiling(1_000, 0, 10_000)).toEqual({ cap: 1_000, left: 10_000, limitedByCeiling: false });
    expect(capUnderCeiling(1_000, 9_000, 10_000)).toEqual({ cap: 1_000, left: 1_000, limitedByCeiling: false });
  });

  it("lowers the cap to what is left", () => {
    expect(capUnderCeiling(1_000, 9_700, 10_000)).toEqual({ cap: 300, left: 300, limitedByCeiling: true });
  });

  it("is zero at or past the ceiling, never negative", () => {
    expect(capUnderCeiling(1_000, 10_000, 10_000)).toEqual({ cap: 0, left: 0, limitedByCeiling: true });
    expect(capUnderCeiling(1_000, 12_000, 10_000)).toEqual({ cap: 0, left: 0, limitedByCeiling: true });
  });
});

it("describeCeiling prints the ceiling, the recorded sum and what is left", () => {
  expect(describeCeiling(9_700, 10_000)).toBe("VOYAGE_TOKEN_CEILING 10,000; crawl_runs records 9,700 tokens, 300 left");
  expect(describeCeiling(12_000, 10_000)).toMatch(/, 0 left$/);
});
