import { describe, expect, it } from "vitest";
import { countryCode, countriesInText, normaliseLocation, regionsInText } from "./location";

describe("countryCode (structured addressCountry)", () => {
  it.each([
    ["United States", "US"],
    ["USA", "US"],
    ["US", "US"],
    ["United Kingdom", "GB"],
    ["UK", "GB"],
    ["Czech Republic", "CZ"],
    ["Czechia", "CZ"],
    ["Trinidad And Tobago", "TT"],
    ["Turkey", "TR"],
    ["Türkiye", "TR"],
    ["South Korea", "KR"],
    ["Côte d'Ivoire", "CI"],
    ["São Tomé & Príncipe", "ST"],
    ["Austrailia", "AU"],
    ["European Union", null],
    ["", null],
    [null, null],
  ])("%s → %s", (name, code) => {
    expect(countryCode(name)).toBe(code);
  });
});

describe("countriesInText (free-text location)", () => {
  it.each<[string, string[]]>([
    ["Lisbon, Portugal", ["PT"]],
    ["Remote - US", ["US"]],
    ["Remote (USA)", ["US"]],
    ["London, UK", ["GB"]],
    ["New York, NY", ["US"]],
    ["Austin, TX", ["US"]],
    ["Remote Office (FL)", ["US"]],
    ["Washington, DC", ["US"]],
    ["Vancouver, BC", ["CA"]],
    ["UAE | Remote", ["AE"]],
    ["India - Bengaluru", ["IN"]],
    ["Santa Fe, New Mexico", ["US"]],
    ["Newark, New Jersey", ["US"]],
    ["Port Moresby, Papua New Guinea", ["PG"]],
    ["Belfast, Northern Ireland", ["GB"]],
    ["Berlin, DE", []],
    ["Remote - European Union", []],
    ["San Francisco", []],
  ])("%s → %j", (text, codes) => {
    expect(countriesInText(text).sort()).toEqual(codes);
  });
});

describe("regionsInText", () => {
  it.each<[string, string[]]>([
    ["Remote - European Union", ["EU"]],
    ["Remote | Worldwide", ["Worldwide"]],
    ["Remote (USA)", ["US"]],
    ["Remote - EU", ["EU"]],
    ["Europe", ["Europe"]],
    ["Stockholm or one of the major European hubs", ["Europe"]],
    ["EMEA (Remote)", ["EMEA"]],
    ["United Kingdom (Remote)", ["UK"]],
    ["Remote - North America", ["Americas"]],
    ["LATAM", ["Americas"]],
    ["APAC", ["APAC"]],
    ["Remote, Global", ["Worldwide"]],
    ["Anywhere", ["Worldwide"]],
    ["Lisbon, Portugal", []],
    ["Austin, TX", []],
  ])("%s → %j", (text, regions) => {
    expect(regionsInText(text).sort()).toEqual(regions);
  });
});

describe("normaliseLocation", () => {
  it("'Remote - European Union' alone → regions ['EU'], no country", () => {
    expect(
      normaliseLocation({ location: "Remote - European Union", addressCountry: "European Union" }),
    ).toEqual({ countries: [], regions: ["EU"] });
  });

  it("collects countries from the primary and secondary locations, sorted and unique", () => {
    expect(
      normaliseLocation({
        location: "Remote - European Union",
        addressCountry: "European Union",
        secondary: [
          { location: "Spain", addressCountry: "Spain" },
          { location: "Barcelona", addressCountry: "Spain" },
          { location: "Berlin", addressCountry: "Germany" },
        ],
      }),
    ).toEqual({ countries: ["DE", "ES"], regions: ["EU"] });
  });

  it("uses the structured country when the string names only a city", () => {
    expect(normaliseLocation({ location: "San Francisco", addressCountry: "USA" })).toEqual({
      countries: ["US"],
      regions: ["US"],
    });
  });

  it("reads the string when there is no structured country", () => {
    expect(normaliseLocation({ location: "New York, NY", addressCountry: null })).toEqual({
      countries: ["US"],
      regions: [],
    });
  });

  it("gives empty arrays, not null, when nothing is known", () => {
    expect(normaliseLocation({ location: "Head Office" })).toEqual({ countries: [], regions: [] });
  });
});
