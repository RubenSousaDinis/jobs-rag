// The address is the search's only state, so it must read back exactly what it wrote. PR 7.

import { describe, expect, it } from "vitest";
import {
  ADDRESS_KEYS,
  EMPTY_FILTERS,
  formatFilters,
  hasFilterParam,
  parseAddress,
  parseFilters,
  readingHref,
  requestFilters,
  searchHref,
  withSort,
  type AddressFilters,
} from "./address";
import { chipRow, chipsOf, withChip, withoutAllChips, withoutChip } from "./chips";

const filters = (over: Partial<AddressFilters>): AddressFilters => ({ ...EMPTY_FILTERS, ...over });

/** Reads a `searchHref` back the way Next hands it to the page: decoded, one value per key. */
function readHref(href: string) {
  const url = new URL(href, "https://example.test");
  return parseAddress(Object.fromEntries(url.searchParams));
}

const EVERY_FILTER = filters({
  workplace: ["remote", "hybrid"],
  includeUnknownWorkplace: true,
  countries: ["PT", "DE"],
  regions: ["EU"],
  salaryMinEur: 100_000,
  includeNoSalary: true,
  functions: ["engineering", "data"],
  seniority: ["senior"],
  postedWithinDays: 30,
  employmentTypes: ["FullTime"],
  companies: ["quarrylane"],
});

describe("the address format", () => {
  it("writes every key in the fixed order, values in their closed list's order", () => {
    expect(formatFilters(EVERY_FILTER)).toBe(
      "wp:remote,hybrid;wpu:1;c:DE,PT;reg:EU;pay:100000;payu:1;fn:engineering,data;sen:senior;days:30;emp:FullTime;co:quarrylane",
    );
    const keys = formatFilters(EVERY_FILTER)
      .split(";")
      .map((p) => p.split(":")[0]);
    expect(keys).toEqual(ADDRESS_KEYS.map((k) => k.key));
  });

  it.each(ADDRESS_KEYS.map((k) => [k.key, k.field] as const))("round-trips %s alone", (key, field) => {
    const one = filters({ [field]: EVERY_FILTER[field] });
    const href = searchHref("backend engineer", one);
    expect(href).toContain(`&f=${key}:`);
    expect(readHref(href)).toEqual({ q: "backend engineer", filters: parseFilters(formatFilters(one)), sort: "relevant" });
    expect(readHref(href).filters[field]).toEqual(canonical(field, EVERY_FILTER[field]));
  });

  it("round-trips every filter together", () => {
    const back = readHref(searchHref("backend engineer, Python", EVERY_FILTER));
    expect(back.q).toBe("backend engineer, Python");
    expect(formatFilters(back.filters)).toBe(formatFilters(EVERY_FILTER));
  });

  it("gives one search one address, whatever order the values came in", () => {
    expect(formatFilters(parseFilters("wp:remote,hybrid,remote;reg:EU"))).toBe("wp:remote,hybrid;reg:EU");
    expect(formatFilters(parseFilters("reg:EU;wp:remote"))).toBe("wp:remote;reg:EU");
  });

  it("ignores a key it does not know, and empty or malformed pairs", () => {
    expect(parseFilters("zz:1;wp:remote;:x;nocolon;sen:")).toEqual(filters({ workplace: ["remote"] }));
  });

  it("passes an unknown value through for the search to drop and report", () => {
    const f = parseFilters("wp:moon;sen:wizard");
    expect(f.workplace).toEqual(["moon"]);
    expect(f.seniority).toEqual(["wizard"]);
    expect(requestFilters(f).workplace).toEqual(["moon"]);
  });

  it("passes a number it cannot read through as the string, so the search answers invalid_input", () => {
    expect(parseFilters("pay:abc").salaryMinEur).toBe("abc");
    expect(parseFilters("pay:1e9").salaryMinEur).toBe("1e9");
    expect(parseFilters("days:-7").postedWithinDays).toBe("-7");
    expect(parseFilters("pay:9999999999").salaryMinEur).toBe("9999999999");
    expect(requestFilters(parseFilters("pay:abc")).salaryMinEur).toBe("abc");
    expect(parseFilters("pay:100000").salaryMinEur).toBe(100_000);
  });

  it("reads a flag as on only for 1", () => {
    expect(parseFilters("payu:1").includeNoSalary).toBe(true);
    expect(parseFilters("payu:true").includeNoSalary).toBe(false);
    expect(parseFilters("wpu:0").includeUnknownWorkplace).toBe(false);
  });

  it("trims q and collapses its whitespace", () => {
    expect(parseAddress({ q: "  backend \n\t engineer   " }).q).toBe("backend engineer");
    expect(parseAddress({ q: ["first  one", "second"] }).q).toBe("first one");
    expect(parseAddress({}).q).toBe("");
    expect(searchHref("  a   b ")).toBe("/search?q=a+b");
  });

  it("encodes only what would break the address, and reads back any value it can parse", () => {
    // ";" and "," split values before this file sees them, so a parsed value never holds them.
    const odd = parseFilters("co:a:b&c d+e#f%g");
    expect(odd.companies).toEqual(["a:b&c d+e#f%g"]);
    const href = searchHref("x", odd);
    expect(href).toBe("/search?q=x&f=co:a%3Ab%26c%20d%2Be%23f%25g");
    expect(readHref(href).filters.companies).toEqual(["a:b&c d+e#f%g"]);
  });

  it("keeps the query's own & and # out of the filter part", () => {
    const back = readHref(searchHref("R&D #1 f=wp:remote", filters({ regions: ["EU"] })));
    expect(back.q).toBe("R&D #1 f=wp:remote");
    expect(back.filters).toEqual(filters({ regions: ["EU"] }));
  });
});

describe("chip → address → query (plan, PR 7 verify)", () => {
  it("switching a chip off writes an address whose query has that filter off and the rest on", () => {
    const on = parseAddress({ q: "backend engineer", f: "wp:remote;reg:EU;pay:100000;fn:engineering" }).filters;
    const chips = chipsOf(on);
    expect(chips.map((c) => c.label)).toEqual(["Remote", "EU", "€100k+", "Engineering"]);
    const region = chips.find((c) => c.id === "reg:EU")!;
    const href = searchHref("backend engineer", withoutChip(on, region));
    expect(href).toBe("/search?q=backend+engineer&f=wp:remote;pay:100000;fn:engineering");
    expect(requestFilters(readHref(href).filters)).toEqual({
      workplace: ["remote"],
      includeUnknownWorkplace: false,
      countries: [],
      regions: [],
      functions: ["engineering"],
      seniority: [],
      employmentTypes: [],
      companies: [],
      salaryMinEur: 100_000,
      includeNoSalary: false,
      postedWithinDays: null,
    });
    // Switched back on, it is the address it was.
    expect(searchHref("backend engineer", withChip(withoutChip(on, region), region))).toBe(searchHref("backend engineer", on));
  });

  it("keeps an off chip in its place, and drops it when a new value replaces a single-valued one", () => {
    const on = filters({ workplace: ["remote"], regions: ["EU"], salaryMinEur: 100_000 });
    const pay = chipsOf(on).find((c) => c.field === "salaryMinEur")!;
    const row = chipRow(withoutChip(on, pay), [pay]);
    expect(row.map((c) => [c.label, c.on])).toEqual([
      ["Remote", true],
      ["EU", true],
      ["€100k+", false],
    ]);
    expect(chipRow(filters({ ...on, salaryMinEur: 80_000 }), [pay]).map((c) => c.label)).toEqual(["Remote", "EU", "€80k+"]);
  });

  it("Clear switches every chip off and keeps the include toggles", () => {
    expect(formatFilters(withoutAllChips(EVERY_FILTER))).toBe("wpu:1;payu:1");
  });
});

describe("the address rule once sentences are read (design 10 handoff, section 4; PR 9c)", () => {
  it("a change by hand keeps f, even empty: f= means by hand, no filter on", () => {
    expect(searchHref("backend", EMPTY_FILTERS, { byHand: true })).toBe("/search?q=backend&f=");
    expect(searchHref("backend", filters({ workplace: ["remote"] }), { byHand: true })).toBe("/search?q=backend&f=wp:remote");
    // PR 7's rule where no sentence is read: no f when no filter is on.
    expect(searchHref("backend", EMPTY_FILTERS)).toBe("/search?q=backend");
  });

  it("a sentence to read has q alone", () => {
    expect(readingHref("  backend   engineer ")).toBe("/search?q=backend+engineer");
  });

  it("f present but empty is told apart from no f", () => {
    const params = (href: string) => Object.fromEntries(new URL(href, "https://example.test").searchParams);
    expect(hasFilterParam(params("/search?q=backend&f="))).toBe(true);
    expect(hasFilterParam(params("/search?q=backend&f=wp:remote"))).toBe(true);
    expect(hasFilterParam(params("/search?q=backend"))).toBe(false);
    expect(readHref("/search?q=backend&f=").filters).toEqual(EMPTY_FILTERS);
  });
});

describe("the sort (PRD 008, flow 3; PR 7f)", () => {
  it("reads sort=newest, and anything else or nothing as Most relevant", () => {
    expect(readHref("/search?q=backend&sort=newest").sort).toBe("newest");
    expect(readHref("/search?q=backend").sort).toBe("relevant");
    expect(readHref("/search?q=backend&sort=oldest").sort).toBe("relevant");
  });

  it("writes sort=newest after the filters, and nothing for Most relevant", () => {
    expect(searchHref("backend", filters({ workplace: ["remote"] }), { sort: "newest" })).toBe("/search?q=backend&f=wp:remote&sort=newest");
    expect(searchHref("backend", EMPTY_FILTERS, { sort: "relevant" })).toBe("/search?q=backend");
  });

  it("keeps the sort through a change by hand (f=) and a sentence to read (no f)", () => {
    expect(readHref(searchHref("backend", EMPTY_FILTERS, { byHand: true, sort: "newest" }))).toMatchObject({ sort: "newest", filters: EMPTY_FILTERS });
    expect(searchHref("backend", EMPTY_FILTERS, { byHand: true, sort: "newest" })).toBe("/search?q=backend&f=&sort=newest");
    expect(readingHref("backend", "newest")).toBe("/search?q=backend&sort=newest");
  });

  it("swaps the sort on an address the server wrote, leaving q and f as they were", () => {
    expect(withSort("/search?q=backend&f=", "newest")).toBe("/search?q=backend&f=&sort=newest");
    expect(withSort("/search?q=backend&f=wp:remote&sort=newest", "relevant")).toBe("/search?q=backend&f=wp:remote");
    expect(withSort("/search?q=backend&sort=newest", "newest")).toBe("/search?q=backend&sort=newest");
  });
});

function canonical(field: keyof AddressFilters, value: unknown) {
  return parseFilters(formatFilters(filters({ [field]: value })))[field];
}
