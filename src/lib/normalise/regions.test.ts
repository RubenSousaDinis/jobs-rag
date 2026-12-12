import { describe, expect, it } from "vitest";
import { COUNTRY_NAMES } from "./countries";
import { REGIONS } from "./enums";
import { expandLocationFilter, passesLocation, REGION_COUNTRIES, REGION_SUBREGIONS, regionsContaining } from "./regions";

describe("REGION_COUNTRIES", () => {
  it("names only ISO-2 codes this repo knows, once each", () => {
    for (const region of REGIONS) {
      const codes = REGION_COUNTRIES[region];
      for (const c of codes) expect(COUNTRY_NAMES[c], `${region}: ${c}`).toBeDefined();
      expect(new Set(codes).size, region).toBe(codes.length);
    }
  });

  it("has the 27 EU members, all inside Europe and EMEA", () => {
    expect(REGION_COUNTRIES.EU).toHaveLength(27);
    for (const c of REGION_COUNTRIES.EU) {
      expect(REGION_COUNTRIES.Europe).toContain(c);
      expect(REGION_COUNTRIES.EMEA).toContain(c);
    }
  });

  it("puts each sub-region's countries inside its parent", () => {
    for (const region of REGIONS) {
      for (const sub of REGION_SUBREGIONS[region]) {
        for (const c of REGION_COUNTRIES[sub]) expect(REGION_COUNTRIES[region], `${sub} ⊂ ${region}: ${c}`).toContain(c);
      }
    }
  });
});

describe("regionsContaining", () => {
  it.each([
    ["PT", ["EMEA", "EU", "Europe"]],
    ["CH", ["EMEA", "Europe"]],
    ["GB", ["EMEA", "Europe", "UK"]],
    ["US", ["Americas", "US"]],
    ["SG", ["APAC"]],
    ["KZ", []],
  ] as const)("%s → %j", (country, regions) => {
    expect(regionsContaining(country).sort()).toEqual([...regions]);
  });
});

describe("expandLocationFilter", () => {
  it("is null with no location filter", () => {
    expect(expandLocationFilter([], [])).toBeNull();
  });

  it.each([
    // [label, job, countries, regions, passes]
    ["EU filter, job only in ES (spec §7's Barcelona case)", { countries: ["ES"], regions: [] }, [], ["EU"], true],
    ["EU filter, job tagged EU", { countries: [], regions: ["EU"] }, [], ["EU"], true],
    ["EU filter, job in GB", { countries: ["GB"], regions: ["UK"] }, [], ["EU"], false],
    ["EU filter, job tagged Europe only", { countries: [], regions: ["Europe"] }, [], ["EU"], false],
    ["Europe filter, job tagged EU", { countries: [], regions: ["EU"] }, [], ["Europe"], true],
    ["Europe filter, job in CH", { countries: ["CH"], regions: [] }, [], ["Europe"], true],
    ["EMEA filter, job in AE", { countries: ["AE"], regions: [] }, [], ["EMEA"], true],
    ["Americas filter, job tagged US", { countries: [], regions: ["US"] }, [], ["Americas"], true],
    ["APAC filter, job in SG", { countries: ["SG"], regions: [] }, [], ["APAC"], true],
    ["any region, job tagged Worldwide", { countries: [], regions: ["Worldwide"] }, [], ["APAC"], true],
    ["country filter, job tagged Worldwide", { countries: [], regions: ["Worldwide"] }, ["PT"], [], true],
    ["Worldwide filter, job in US only", { countries: ["US"], regions: ["US"] }, [], ["Worldwide"], false],
    ["Worldwide filter, job tagged Worldwide", { countries: [], regions: ["Worldwide"] }, [], ["Worldwide"], true],
    ["country PT, job in ES", { countries: ["ES"], regions: [] }, ["PT"], [], false],
    ["country PT, job tagged EU only", { countries: [], regions: ["EU"] }, ["PT"], [], true],
    ["country PT, job tagged EMEA only", { countries: [], regions: ["EMEA"] }, ["PT"], [], true],
    ["country CH, job tagged Europe only", { countries: [], regions: ["Europe"] }, ["CH"], [], true],
    ["country CH, job tagged EU only", { countries: [], regions: ["EU"] }, ["CH"], [], false],
    ["country US, job tagged Americas only", { countries: [], regions: ["Americas"] }, ["US"], [], true],
    ["country GB, job tagged UK only", { countries: [], regions: ["UK"] }, ["GB"], [], true],
    ["country GB, job tagged EU only", { countries: [], regions: ["EU"] }, ["GB"], [], false],
    ["country US, job tagged APAC only", { countries: [], regions: ["APAC"] }, ["US"], [], false],
    ["country PT or region US, job in US", { countries: ["US"], regions: [] }, ["PT"], ["US"], true],
  ] as const)("%s", (_label, job, countries, regions, passes) => {
    expect(passesLocation(job, expandLocationFilter(countries, regions))).toBe(passes);
  });
});
