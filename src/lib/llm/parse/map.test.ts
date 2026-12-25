// Reading the model's answer and mapping it to search filters: pure. PR 9a.

import { describe, expect, it } from "vitest";
import { toEur } from "../../normalise/fx";
import { companySlugGuess, mapToFilters, readParseResponse } from "./map";
import type { ParseResponse } from "./request";
import type { ParseOutput } from "./schema";

const blank: ParseOutput = {
  semantic_query: "engineer",
  keywords: [],
  filters: {
    workplace: [],
    countries: [],
    regions: [],
    salary_min: null,
    seniority: [],
    function: [],
    employment_type: [],
    posted_within_days: null,
    companies: [],
  },
  not_filterable: [],
};

function answer(body: unknown, over: Partial<ParseResponse> = {}): ParseResponse {
  return {
    model: "claude-haiku-5-5",
    usage: { input_tokens: 900, output_tokens: 120 },
    stop_reason: "end_turn",
    content: [{ type: "text", text: typeof body === "string" ? body : JSON.stringify(body) }],
    ...over,
  };
}

const withFilters = (f: Record<string, unknown>) => ({ ...blank, filters: { ...blank.filters, ...f } });

describe("readParseResponse", () => {
  it("reads a valid answer, skipping a thinking block before the text", () => {
    const r = readParseResponse(answer(blank, { content: [{ type: "thinking" }, { type: "text", text: JSON.stringify(blank) }] }));
    expect(r).toEqual({ ok: true, output: blank, dropped: [] });
  });

  it("reads only text blocks: a thinking block as the API sends it, and any other block carrying a text string, are skipped", () => {
    // The reference's thinking block: `thinking` (empty by default on Haiku 5.5) and `signature`.
    const thinking = { type: "thinking", thinking: "", signature: "sig" };
    const other = { type: "server_note", text: "this is not the answer" };
    const r = readParseResponse(answer(blank, { content: [thinking, other, { type: "text", text: JSON.stringify(blank) }] as ParseResponse["content"] }));
    expect(r).toEqual({ ok: true, output: blank, dropped: [] });
  });

  it("drops unknown enum values and reports each one; known values pass", () => {
    const r = readParseResponse(
      answer(withFilters({ workplace: ["remote", "anywhere"], seniority: ["senior", "ninja"], function: ["devops"], regions: ["EU", "LATAM"], employment_type: ["Freelance"] })),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.output.filters.workplace).toEqual(["remote"]);
    expect(r.output.filters.seniority).toEqual(["senior"]);
    expect(r.output.filters.function).toEqual([]);
    expect(r.output.filters.regions).toEqual(["EU"]);
    expect(r.output.filters.employment_type).toEqual([]);
    expect(r.dropped).toEqual(['workplace: "anywhere"', 'regions: "LATAM"', 'seniority: "ninja"', 'function: "devops"', 'employment_type: "Freelance"']);
  });

  it("a refusal is a refusal, whatever the content says", () => {
    const r = readParseResponse(answer(blank, { stop_reason: "refusal", stop_details: { type: "refusal", category: "cyber", explanation: null } }));
    expect(r).toEqual({ ok: false, reason: "model_refused", category: "cyber" });
  });

  it.each([
    ["max_tokens", "truncated"],
    ["tool_use", "unexpected_stop"],
    [null, "unexpected_stop"],
  ] as const)("stop_reason %j is invalid output (%s), even with valid JSON", (stop, detail) => {
    expect(readParseResponse(answer(blank, { stop_reason: stop }))).toEqual({ ok: false, reason: "invalid_output", detail });
  });

  it.each([
    ["no text block", answer(blank, { content: [{ type: "thinking" }] }), "no_text"],
    ["not JSON", answer("Sure! Here are your filters: remote"), "not_json"],
    ["a field missing", answer({ semantic_query: "x", keywords: [], not_filterable: [] }), "schema"],
    ["a wrong type", answer(withFilters({ countries: "PT" })), "schema"],
    ["a runaway list", answer(withFilters({ companies: Array.from({ length: 51 }, (_, i) => `c${i}`) })), "schema"],
    ["a runaway value", answer(withFilters({ countries: ["x".repeat(101)] })), "schema"],
  ] as const)("%s is invalid output", (_name, response, detail) => {
    expect(readParseResponse(response)).toEqual({ ok: false, reason: "invalid_output", detail });
  });
});

describe("mapToFilters", () => {
  it("renames §8 fields to the search's and runs parseSearchRequest's checks", () => {
    const m = mapToFilters(
      withFilters({
        workplace: ["remote"],
        countries: ["pt", "ZZ", "Portugal"],
        regions: ["EU"],
        seniority: ["senior"],
        function: ["engineering"],
        employment_type: ["FullTime"],
        companies: ["Quillfern Labs", "Acme, Inc."],
        posted_within_days: 7,
      }) as ParseOutput,
      "q",
    );
    expect(m.filters).toEqual({
      workplace: ["remote"],
      includeUnknownWorkplace: false,
      includeUnknownLocation: false,
      countries: ["PT"],
      regions: ["EU"],
      functions: ["engineering"],
      seniority: ["senior"],
      employmentTypes: ["FullTime"],
      companies: ["quillfern-labs"],
      salaryMinEur: null,
      includeNoSalary: false,
      postedWithinDays: 7,
    });
    expect(m.dropped).toEqual(['countries: "ZZ"', 'countries: "PORTUGAL"', 'companies: "acme,-inc."']);
  });

  it("converts the salary floor with the normaliser's FX table", () => {
    const m = mapToFilters(withFilters({ salary_min: { amount: 80_000, currency: "GBP" } }) as ParseOutput, "q");
    expect(m.filters.salaryMinEur).toBe(Math.round(toEur(80_000, "GBP")!));
    expect(m.filters.salaryMinEur).toBe(95_803);
    expect(m.dropped).toEqual([]);
    expect(mapToFilters(withFilters({ salary_min: { amount: 120_000, currency: "eur" } }) as ParseOutput, "q").filters.salaryMinEur).toBe(120_000);
  });

  it("an unknown currency drops the salary filter and says so", () => {
    const m = mapToFilters(withFilters({ salary_min: { amount: 100_000, currency: "XAU" } }) as ParseOutput, "q");
    expect(m.filters.salaryMinEur).toBeNull();
    expect(m.dropped).toEqual(['salary_min: {"amount":100000,"currency":"XAU"} (unknown currency)']);
  });

  it.each([0, -5, 120, 1e12, Number.NaN])("an implausible yearly amount (%s) drops the salary filter", (amount) => {
    const m = mapToFilters(withFilters({ salary_min: { amount, currency: "EUR" } }) as ParseOutput, "q");
    expect(m.filters.salaryMinEur).toBeNull();
    expect(m.dropped).toHaveLength(1);
  });

  it.each([0, -1, 2.5, 3_651])("posted_within_days %s is dropped, not sent", (d) => {
    const m = mapToFilters(withFilters({ posted_within_days: d }) as ParseOutput, "q");
    expect(m.filters.postedWithinDays).toBeNull();
    expect(m.dropped).toEqual([`posted_within_days: ${d}`]);
  });

  it("company names become slug guesses", () => {
    expect(companySlugGuess("  United Talent Agency ")).toBe("united-talent-agency");
    expect(companySlugGuess("quarrylane")).toBe("quarrylane");
  });
});
