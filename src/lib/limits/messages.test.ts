import { describe, expect, it } from "vitest";
import { describeRefusal, searchEmbedRetryable } from "./messages";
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

  it("a refused embedding says why search by meaning is paused, in the design 07 words (PR 7)", () => {
    const ip: Refusal = { ok: false, reason: "rate_limited", action: "search", scope: "ip", retryAt: new Date("2027-01-01T14:00:00Z") };
    const global: Refusal = { ok: false, reason: "rate_limited", action: "search", scope: "global", retryAt: at };
    expect(describeRefusal("search_embed", ip).message).toBe(
      "This address has run more than 120 searches this hour. Search by meaning is back at 14:00 UTC.",
    );
    expect(describeRefusal("search_embed", global).message).toBe(
      "The site has reached today’s limit of 20,000 searches by meaning. It is back at 00:00 UTC.",
    );
    for (const cause of ["database", "config"] as const) {
      expect(describeRefusal("search_embed", { ok: false, reason: "unavailable", cause }).message).toBe(
        "The counter behind the search limit could not be reached, so search by meaning is off for now.",
      );
    }
    expect(searchEmbedRetryable(ip)).toBe(false);
    expect(searchEmbedRetryable({ ok: false, reason: "unavailable", cause: "database" })).toBe(true);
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
