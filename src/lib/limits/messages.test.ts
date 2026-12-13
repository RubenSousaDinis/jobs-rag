import { describe, expect, it } from "vitest";
import { describeRefusal, searchEmbedRetryable, searchParsePaused } from "./messages";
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
    expect(describeRefusal("search_parse", r).fallback).toBe("manual_chips");
  });

  it("a refused parse says why automatic filters are off, in the design 10 words (handoff 6.2, PR 9c)", () => {
    const words = (r: Refusal) => describeRefusal("search_parse", r).message;
    expect(words({ ok: false, reason: "rate_limited", action: "parse", scope: "ip", retryAt: new Date("2027-01-01T15:00:00Z") })).toBe(
      "This address has had 30 sentences read this hour. Automatic filters are back at 15:00 UTC.",
    );
    expect(words({ ok: false, reason: "rate_limited", action: "parse", scope: "global", retryAt: at })).toBe(
      "The site has read today’s 1,500 sentences. Automatic filters are back at 00:00 UTC.",
    );
    expect(words({ ok: false, reason: "budget_exhausted", period: "day", resetsAt: at })).toBe(
      "Today’s budget for model calls ($2) is spent. Automatic filters are back at 00:00 UTC.",
    );
    expect(words({ ok: false, reason: "budget_exhausted", period: "month", resetsAt: at })).toBe(
      "This month’s budget for model calls ($40) is spent. Automatic filters are back on 1 January.",
    );
    expect(words({ ok: false, reason: "budget_exhausted", period: "month", resetsAt: new Date("2027-03-01T00:00:00Z") })).toMatch(/back on 1 March\.$/);
    for (const r of [refusals[4]!, refusals[5]!, refusals[6]!]) {
      expect(words(r)).toBe("The counter behind the limits could not be reached, so no model was called.");
    }
    expect(refusals.map(searchParsePaused)).toEqual([true, true, true, true, false, false, false]);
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

  // PR 10d: design 10's words (section 6.1), from llm/match/words.ts, the page's one source.
  it("a CV match past its limit says today's matches are used up, in the design 10 words", () => {
    expect(describeRefusal("cv_match", refusals[0]!).message).toMatch(/^Today’s matches are used up for this address\. Each address gets 3 matches a day/);
    expect(describeRefusal("cv_match", refusals[1]!).message).toBe(
      "Today’s matches are used up for everyone. The site runs 30 matches a day in all, because a match costs about $0.10 and this site runs on a fixed budget. You did nothing wrong, and this did not use one of yours. Search still works.",
    );
    expect(describeRefusal("cv_match", refusals[2]!).message).toMatch(/^Matching is paused until tomorrow\./);
  });

  it("a CV match past the monthly budget names the day it reopens", () => {
    expect(describeRefusal("cv_match", refusals[3]!).message).toMatch(/^Matching is paused until 1 January\./);
  });

  it("a call over the cap is a fault of this site, with no advice to shorten the CV (design 10, question B)", () => {
    const { message } = describeRefusal("cv_match", refusals[4]!);
    expect(message).toContain("That is a fault in this site, not in your CV.");
    expect(message).not.toMatch(/shorter|shorten/i);
  });

  it("no refusal leaks a cost or a cause to the visitor", () => {
    for (const r of refusals) {
      for (const feature of ["search_parse", "search_embed", "cv_match"] as const) {
        const { message } = describeRefusal(feature, r);
        // The budget's caps are shown on the parse notice on purpose (design 10, decision 9); what a
        // call cost, and why the counter failed, never are.
        // The match's cost estimate ("about $0.10") is shown on purpose too (design 10, decision 9).
        const capsShown = (feature === "search_parse" && r.reason === "budget_exhausted") || feature === "cv_match";
        expect(message).not.toMatch(capsShown ? /database|config|secret/i : /\$|database|config|secret/i);
        expect(message).not.toContain("3.000000");
      }
    }
  });
});
