// Validation of search requests: shapes rejected, unknown values dropped. The SQL side of the same
// hostile input runs against a real database in search.test.ts.
import { describe, expect, it } from "vitest";
import { hasFilters, parseSearchRequest } from "./filters";

describe("parseSearchRequest", () => {
  it("fills defaults: hybrid, cache on, 20 cards, no filters", () => {
    const { request, dropped } = parseSearchRequest({ query: "rust" });
    expect(request).toMatchObject({ query: "rust", mode: "hybrid", noCache: false, limit: 20, vectorPath: "auto" });
    expect(hasFilters(request.filters)).toBe(false);
    expect(dropped).toEqual([]);
  });

  it("drops enum values outside the closed lists and reports each one", () => {
    const { request, dropped } = parseSearchRequest({
      query: "x",
      filters: {
        workplace: ["remote", "Remote", "remote'); drop table jobs; --"],
        regions: ["EU", "Mars"],
        functions: ["engineering", "1=1"],
        seniority: ["senior", "senior OR 1=1"],
        employmentTypes: ["FullTime", "fulltime"],
        countries: ["pt", " es ", "ZZ", "PRT", "'; --"],
        companies: ["acme", "acme-labs", "a'b", "x; delete from chunks", ""],
      },
    });
    expect(request.filters).toMatchObject({
      workplace: ["remote"],
      regions: ["EU"],
      functions: ["engineering"],
      seniority: ["senior"],
      employmentTypes: ["FullTime"],
      countries: ["PT", "ES"],
      companies: ["acme", "acme-labs"],
    });
    expect(dropped).toHaveLength(12);
    expect(dropped).toContain(`workplace: "remote'); drop table jobs; --"`);
  });

  it("de-duplicates values", () => {
    const { request } = parseSearchRequest({ query: "x", filters: { countries: ["PT", "pt"], workplace: ["remote", "remote"] } });
    expect(request.filters.countries).toEqual(["PT"]);
    expect(request.filters.workplace).toEqual(["remote"]);
  });

  it.each([
    ["a query that is not a string", { query: 42 }],
    ["a missing query", {}],
    ["a query over 2,000 characters", { query: "a".repeat(2_001) }],
    ["an unknown mode", { query: "x", mode: "rerank" }],
    ["a salary as text", { query: "x", filters: { salaryMinEur: "120000; drop table jobs" } }],
    ["a negative salary", { query: "x", filters: { salaryMinEur: -1 } }],
    ["a fractional day count", { query: "x", filters: { postedWithinDays: 1.5 } }],
    ["a list that is a string", { query: "x", filters: { countries: "PT" } }],
    ["a list of 51 values", { query: "x", filters: { countries: Array(51).fill("PT") } }],
    ["a value over 100 characters", { query: "x", filters: { companies: ["a".repeat(101)] } }],
    ["a limit over 50", { query: "x", limit: 51 }],
  ])("rejects %s", (_label, input) => {
    expect(() => parseSearchRequest(input)).toThrow();
  });
});

describe("includeUnknownLocation (PR 5ag)", () => {
  it("is off by default, is a boolean, and narrows nothing alone", () => {
    expect(parseSearchRequest({ query: "x" }).request.filters.includeUnknownLocation).toBe(false);
    expect(parseSearchRequest({ query: "x", filters: { countries: ["PT"] } }).request.filters.includeUnknownLocation).toBe(false);
    const on = parseSearchRequest({ query: "x", filters: { includeUnknownLocation: true } }).request.filters;
    expect(on.includeUnknownLocation).toBe(true);
    expect(hasFilters(on)).toBe(false);
    expect(() => parseSearchRequest({ query: "x", filters: { includeUnknownLocation: "yes" } })).toThrow();
  });
});
