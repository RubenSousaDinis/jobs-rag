// Every state of design 10 handoff 6.2 in its exact words, and the slot table's search rows
// (section 7). PR 9c.

import { describe, expect, it } from "vitest";
import type { ParseFailure, ParseQueryResult } from "../llm/parse/parse-query";
import { parseFallback } from "../llm/parse/parse-query";
import { NOW } from "../../test/search-fixtures";
import type { NoticeCopy } from "./copy";
import { dollars, droppedLine, pageNotice, parseTiming, readingView, unfilteredLine } from "./reading";
import { stressNotFilterable, testParse } from "./server/test-states";

const SENTENCE = "backend engineer, Python, remote in the EU, over €100k, with visa sponsorship";
const fail = (failure: ParseFailure) => ({ result: parseFallback(SENTENCE, failure), ms: 4.2 });
const PARSE_SENTENCE = "Your sentence was not read into filters, so these results use all your words, with no filter on. Set filters with the chips.";

describe("the “Not filtered” line (6.2)", () => {
  it.each([
    [["visa sponsorship"], "Not filtered: “visa sponsorship”. This site has no filter for it, so check each ad."],
    [["visa sponsorship", "a four-day week"], "Not filtered: “visa sponsorship”, “a four-day week”. This site has no filter for them, so check each ad."],
    [["a", "b", "c"], "Not filtered: “a”, “b”, “c”. This site has no filter for them, so check each ad."],
    [["a", "b", "c", "d", "e"], "Not filtered: “a”, “b”, “c” and 2 more. This site has no filter for them, so check each ad."],
  ])("%j", (values, words) => {
    expect(unfilteredLine(values)).toBe(words);
  });

  it("empty: no line", () => {
    expect(unfilteredLine([])).toBeNull();
  });

  it("an entry over 60 characters is cut at 60 with …; 20 of 200 characters: three, and 17 more (◆)", () => {
    const nf = stressNotFilterable();
    const line = unfilteredLine(nf)!;
    expect(line).toBe(`Not filtered: “${nf[0]!.slice(0, 60)}…”, “${nf[1]!.slice(0, 60)}…”, “${nf[2]!.slice(0, 60)}…” and 17 more. This site has no filter for them, so check each ad.`);
  });
});

describe("the dropped line (3.4, item 5)", () => {
  it("singular, plural, none", () => {
    expect(droppedLine(1)).toBe("1 value the model returned was not usable and was dropped. See How this search ran.");
    expect(droppedLine(2)).toBe("2 values the model returned were not usable and were dropped. See How this search ran.");
    expect(droppedLine(0)).toBeNull();
  });
});

describe("notices (6.2)", () => {
  const cases: [string, ParseFailure, string, string, boolean][] = [
    ["timeout", { reason: "timeout" }, "Automatic filters are unavailable.", "The model took longer than 2.5 seconds to read the sentence.", true],
    ["model_refused", { reason: "model_refused", category: null }, "Automatic filters are unavailable.", "The model declined to read this sentence.", false],
    ["invalid_output", { reason: "invalid_output", detail: "schema" }, "Automatic filters are unavailable.", "The model’s answer could not be used.", true],
    ["api_error", { reason: "api_error", status: 500 }, "Automatic filters are unavailable.", "The model’s API answered with an error.", true],
    [
      "rate_limited ip",
      { reason: "not_allowed", refusal: { ok: false, reason: "rate_limited", action: "parse", scope: "ip", retryAt: new Date("2026-12-13T15:00:00Z") } },
      "Automatic filters are paused.",
      "This address has had 30 sentences read this hour. Automatic filters are back at 15:00 UTC.",
      false,
    ],
    [
      "rate_limited global",
      { reason: "not_allowed", refusal: { ok: false, reason: "rate_limited", action: "parse", scope: "global", retryAt: new Date("2026-12-14T00:00:00Z") } },
      "Automatic filters are paused.",
      "The site has read today’s 1,500 sentences. Automatic filters are back at 00:00 UTC.",
      false,
    ],
    [
      "budget day",
      { reason: "not_allowed", refusal: { ok: false, reason: "budget_exhausted", period: "day", resetsAt: new Date("2026-12-14T00:00:00Z") } },
      "Automatic filters are paused.",
      "Today’s budget for model calls ($2) is spent. Automatic filters are back at 00:00 UTC.",
      false,
    ],
    [
      "budget month",
      { reason: "not_allowed", refusal: { ok: false, reason: "budget_exhausted", period: "month", resetsAt: new Date("2027-01-01T00:00:00Z") } },
      "Automatic filters are paused.",
      "This month’s budget for model calls ($40) is spent. Automatic filters are back on 1 January.",
      false,
    ],
    [
      "unavailable",
      { reason: "not_allowed", refusal: { ok: false, reason: "unavailable", cause: "database" } },
      "Automatic filters are unavailable.",
      "The counter behind the limits could not be reached, so no model was called.",
      true,
    ],
    [
      "call_exceeds_budget",
      { reason: "not_allowed", refusal: { ok: false, reason: "call_exceeds_budget", worstCaseUsd: "9.000000" } },
      "Automatic filters are unavailable.",
      "The counter behind the limits could not be reached, so no model was called.",
      true,
    ],
    ["a reason the page does not know", { reason: "something_new" } as unknown as ParseFailure, "Automatic filters are unavailable.", "The sentence could not be read.", true],
  ];

  it.each(cases)("%s", (_name, failure, heading, why, retry) => {
    expect(pageNotice(fail(failure), null, false)).toEqual({ heading, sentence: PARSE_SENTENCE, why, parts: [], retry });
  });

  it("invalid_query: PR 7's invalid state, no notice of this kind", () => {
    expect(pageNotice(fail({ reason: "invalid_query" }), null, false)).toBeNull();
  });

  it("a reading that worked, and no meaning notice: none", () => {
    expect(pageNotice(testParse("model", SENTENCE, NOW), null, false)).toBeNull();
    expect(pageNotice(null, null, false)).toBeNull();
  });

  const meaningPaused: NoticeCopy = {
    heading: "Search by meaning is paused.",
    sentence: "These results come from word matching only, so jobs that say it in other words are missing.",
    why: "This address has run more than 120 searches this hour. Search by meaning is back at 15:00 UTC.",
    retry: false,
  };
  const BOTH = "Your sentence was not read into filters, and the jobs were found by word matching only. Set filters with the chips; jobs that say it in other words are missing.";

  it("both at once (#parse-both): one box, automatic filters first", () => {
    expect(pageNotice(testParse("paused-ip", SENTENCE, new Date("2026-12-13T14:20:00Z")), meaningPaused, true)).toEqual({
      heading: "Two parts of this search are paused.",
      sentence: BOTH,
      why: null,
      parts: [
        { label: "Automatic filters: paused.", why: "This address has had 30 sentences read this hour. Automatic filters are back at 15:00 UTC." },
        { label: "Search by meaning: paused.", why: meaningPaused.why },
      ],
      retry: false,
    });
  });

  it("both unavailable, and two that differ; Try again once when either offers it", () => {
    const meaningDown: NoticeCopy = { ...meaningPaused, heading: "Search by meaning is unavailable.", why: "The embedding provider answered with an error.", retry: true };
    const both = pageNotice(fail({ reason: "timeout" }), meaningDown, false)!;
    expect(both.heading).toBe("Two parts of this search are unavailable.");
    expect(both.parts.map((p) => p.label)).toEqual(["Automatic filters: unavailable.", "Search by meaning: unavailable."]);
    expect(both.retry).toBe(true);
    const mixed = pageNotice(fail({ reason: "model_refused", category: null }), meaningPaused, true)!;
    expect(mixed.heading).toBe("Two parts of this search did not run.");
    expect(mixed.retry).toBe(false);
  });

  it("search by meaning alone keeps PR 7's notice", () => {
    expect(pageNotice(testParse("model", SENTENCE, NOW), meaningPaused, true)).toEqual({ ...meaningPaused, parts: [] });
  });
});

describe("the reading in the panel and the margin (3.6; slot table, section 7)", () => {
  it("read by the model: the call line without tokens (P1), the rows, the JSON, the margin line", () => {
    const view = readingView(testParse("model", SENTENCE, NOW), SENTENCE);
    expect(view.callLine).toBe("claude-haiku-5-5 · $0.00015");
    expect(view.rows).toEqual([
      { label: "filters", value: "Remote, EU, €100k+, Engineering" },
      { label: "not filtered", value: "“visa sponsorship”" },
      { label: "dropped", value: "nothing" },
    ]);
    expect(view.chipIds).toEqual(["wp:remote", "reg:EU", "pay:100000", "fn:engineering"]);
    expect(JSON.parse(view.json!)).toEqual({
      semanticQuery: "backend engineer Python",
      keywords: ["Python"],
      filters: expect.objectContaining({ workplace: ["remote"], regions: ["EU"] }),
      notFilterable: ["visa sponsorship"],
    });
    expect(view.noteLine).toBe("sentence read by claude-haiku-5-5 in 412 ms");
    expect(view.unfiltered).toBe("Not filtered: “visa sponsorship”. This site has no filter for it, so check each ad.");
    expect(view.dropped).toBeNull();
  });

  it("“searched as” only when the search ran on something other than the sentence (P5: today never)", () => {
    const run = testParse("model", SENTENCE, NOW);
    expect(readingView(run, SENTENCE).rows.map((r) => r.label)).not.toContain("searched as");
    expect(readingView(run, "backend engineer Python").rows[0]).toEqual({ label: "searched as", value: "“backend engineer Python”" });
  });

  it("from the cache", () => {
    const view = readingView(testParse("cache", SENTENCE, NOW), SENTENCE);
    expect(view.callLine).toBe("answer from the cache: no model call, no cost");
    expect(view.cached).toBe(true);
    expect(view.noteLine).toBe("sentence read from the cache, no model call");
  });

  it("call null but source model (should not happen): model alone; no time measured: no “in”", () => {
    const run = testParse("model", SENTENCE, NOW);
    const result = { ...run.result, call: null } as ParseQueryResult;
    expect(readingView({ result, ms: null }, SENTENCE).callLine).toBe("claude-haiku-5-5");
    expect(readingView({ result, ms: null }, SENTENCE).noteLine).toBe("sentence read by claude-haiku-5-5");
  });

  it("the sentence named no filter: no chips, rows say none, the margin still says it was read", () => {
    const view = readingView(testParse("empty", SENTENCE, NOW), SENTENCE);
    expect(view.chipIds).toEqual([]);
    expect(view.rows[0]).toEqual({ label: "filters", value: "none" });
    expect(view.unfiltered).toBeNull();
    expect(view.noteLine).toBe("sentence read by claude-haiku-5-5 in 398 ms");
  });

  it("not read", () => {
    const view = readingView(fail({ reason: "timeout" }), SENTENCE);
    expect(view).toMatchObject({ ok: false, chipIds: [], json: null, rows: [], unfiltered: null, dropped: null });
    expect(view.callLine).toBe("not read: The model took longer than 2.5 seconds to read the sentence.");
    expect(view.noteLine).toBe("sentence not read: no filters");
  });

  it("stress (◆): the panel lists every value cut at 60, the dropped entries joined by “; ”, and the JSON keeps them whole", () => {
    const view = readingView(testParse("stress", SENTENCE, NOW), SENTENCE);
    const nf = stressNotFilterable();
    expect(view.rows.find((r) => r.label === "not filtered")!.value.split("”, “")).toHaveLength(20);
    expect(view.rows.find((r) => r.label === "dropped")!.value).toContain('(not a plausible yearly salary); function: "wizardry');
    expect(view.dropped).toBe("2 values the model returned were not usable and were dropped. See How this search ran.");
    expect(JSON.parse(view.json!).notFilterable).toEqual(nf);
  });

  it.each([
    ["model", "claude-haiku-5-5 · $0.00015", 412],
    ["cache", "from the cache", 3.1],
    ["timeout", "no answer in 2.5 seconds: stopped", 2_500],
    ["paused-ip", "refused before any model call", 4.2],
    ["budget-month", "refused before any model call", 4.2],
    ["refused", "the model declined to read it", 380],
    ["invalid", "the model’s answer could not be used", 410],
    ["api_error", "the model’s API answered with an error", 95],
    ["unknown", "not read", 4.2],
  ] as const)("the parse row's note: %s", (state, note, ms) => {
    expect(parseTiming(testParse(state, SENTENCE, NOW))).toEqual({ ms, note });
  });

  it("not measured: no parse row", () => {
    expect(parseTiming({ result: testParse("model", SENTENCE, NOW).result, ms: null })).toBeNull();
  });

  it.each([
    ["0.000150", "$0.00015"],
    ["0.010000", "$0.01"],
    ["0.100000", "$0.10"],
    ["1.000000", "$1.00"],
  ])("dollars(%s) = %s", (input, out) => {
    expect(dollars(input)).toBe(out);
  });
});
