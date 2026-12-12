import { describe, expect, it } from "vitest";
import { describeRefusal } from "./messages";
import type { Refusal } from "./refusal";

const at = new Date("2027-01-01T00:00:00Z");
const refusals: Refusal[] = [
  { ok: false, reason: "rate_limited", action: "parse", scope: "ip", retryAt: at },
  { ok: false, reason: "rate_limited", action: "cv_match", scope: "global", retryAt: at },
  { ok: false, reason: "budget_exhausted", period: "day", resetsAt: at },
  { ok: false, reason: "budget_exhausted", period: "month", resetsAt: at },
  { ok: false, reason: "call_exceeds_budget", worstCaseUsd: "3.000000" },
  { ok: false, reason: "unavailable", cause: "database" },
  { ok: false, reason: "unavailable", cause: "config" },
];

describe("describeRefusal (spec §11, past the limit)", () => {
  it.each(refusals)("a refused parse keeps the search, with manual chips: %o", (r) => {
    const notice = describeRefusal("search_parse", r);
    expect(notice.fallback).toBe("manual_chips");
    expect(notice.message).toMatch(/^Search still runs\./);
  });

  it.each(refusals)("a refused embedding falls back to text only: %o", (r) => {
    expect(describeRefusal("search_embed", r).fallback).toBe("text_only");
  });

  it("a CV match past its limit says today's matches are used up", () => {
    expect(describeRefusal("cv_match", refusals[0]!).message).toMatch(/^Today's matches are used up\./);
    expect(describeRefusal("cv_match", refusals[1]!).message).toMatch(/^Today's matches are used up for everyone\./);
    expect(describeRefusal("cv_match", refusals[2]!).message).toMatch(/^Today's matches are used up\./);
  });

  it("a CV match past the monthly budget names the day it reopens", () => {
    expect(describeRefusal("cv_match", refusals[3]!).message).toContain("2027-01-01");
  });

  it("no refusal leaks a cost or a cause to the visitor", () => {
    for (const r of refusals) {
      for (const feature of ["search_parse", "search_embed", "cv_match"] as const) {
        const { message } = describeRefusal(feature, r);
        expect(message).not.toMatch(/\$|database|config|secret/i);
      }
    }
  });
});
