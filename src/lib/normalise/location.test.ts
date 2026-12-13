import { describe, expect, it } from "vitest";
import { countryCode, countriesInText, normaliseLocation, regionsInText } from "./location";
import { expandLocationFilter, passesLocation } from "./regions";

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

// PR 2c: place names that contain or equal a country's name, and postal codes that are both a US
// state and a country. A US context wins over a country of the same name (rule in location.ts).
describe("countriesInText: US places named like countries", () => {
  it.each<[string, string[]]>([
    // Rule 1: a part followed by a US state is a US town or county.
    ["Jersey City, NJ", ["US"]],
    ["Jersey City, New Jersey", ["US"]],
    ["Lebanon, NH", ["US"]],
    ["Lebanon, New Hampshire", ["US"]],
    ["Panama City, FL", ["US"]],
    ["Mexico, MO", ["US"]],
    ["Paris, TX", ["US"]],
    ["Peru, IN", ["US"]],
    ["Brazil, IN", ["US"]],
    ["Poland, OH", ["US"]],
    ["Denmark, WI", ["US"]],
    ["Jordan, MN", ["US"]],
    ["Lebanon, NH | Remote", ["US"]],
    // State names that contain country names stay whole.
    ["Albuquerque, New Mexico", ["US"]],
    ["Indianapolis, Indiana", ["US"]],
    ["Trenton, New Jersey", ["US"]],
    // Rule 3: Georgia is the state only next to another US marker.
    ["Atlanta, Georgia, USA", ["US"]],
    ["Atlanta, Georgia, United States", ["US"]],
    ["Savannah, GA", ["US"]],
    ["Tbilisi, Georgia", ["GE"]],
    ["Atlanta, Georgia", ["GE"]],
  ])("%s → %j", (text, codes) => {
    expect(countriesInText(text).sort()).toEqual(codes);
  });
});

describe("countriesInText: real countries keep their tags", () => {
  it.each<[string, string[]]>([
    ["Mexico City, Mexico", ["MX"]],
    ["Mexico City", ["MX"]],
    ["Panama City, Panama", ["PA"]],
    ["Beirut, Lebanon", ["LB"]],
    ["Lima, Peru", ["PE"]],
    ["Amman, Jordan", ["JO"]],
    ["St Helier, Jersey", ["JE"]],
    ["Conakry, Guinea", ["GN"]],
    ["Malabo, Equatorial Guinea", ["GQ"]],
    ["Bissau, Guinea-Bissau", ["GW"]],
    ["Port Moresby, Papua New Guinea", ["PG"]],
    ["Pune, India", ["IN"]],
    ["Pune, IN", []],
    ["Berlin, DE", []],
    ["Berlin, Germany", ["DE"]],
    ["Paris, France", ["FR"]],
    ["Remote - Canada, United States", ["CA", "US"]],
    ["Remote - US or Canada", ["CA", "US"]],
    ["London, UK | New York, NY", ["GB", "US"]],
    ["Bogota, Colombia or Lima, Peru", ["CO", "PE"]],
    ["Portland, OR", ["US"]],
    ["Boulder, CO or New York", ["US"]],
  ])("%s → %j", (text, codes) => {
    expect(countriesInText(text).sort()).toEqual(codes);
  });
});

// PR 2c round 1: a comma list of several places keeps every country (CTO review). Rule 1 fires only
// where a town can stand; rule 2 only when the part next to the code names the country.
describe("countriesInText: comma lists of several places keep every country", () => {
  it.each<[string, string[]]>([
    ["London, UK, New York, NY", ["GB", "US"]],
    ["Lisbon, Portugal, Madrid, Spain, New York", ["ES", "PT", "US"]],
    ["San Francisco, CA, Toronto, Canada", ["CA", "US"]],
    ["Chicago, IL, Tel Aviv, Israel", ["IL", "US"]],
    ["Paris, France, Texas", ["FR", "US"]],
    ["Dublin, Ireland, CA", ["IE", "US"]],
    ["Remote (Mexico, Colorado)", ["MX", "US"]],
    ["UK, New York", ["GB", "US"]],
    ["Remote - Canada, New York", ["CA", "US"]],
    ["Germany, Washington", ["DE", "US"]],
    // Ambiguous, kept as the country (not in a town position): see the rule's comment.
    ["Remote (Peru, IN)", ["PE"]],
    // A state name followed by a state code is a town and marks nothing before it.
    ["Berlin, Germany, Indiana, PA", ["DE", "US"]],
    // ...and here it decides: without that, "Indiana" would mark "Canada" (a first part) as a town.
    ["Canada, Indiana, PA", ["CA", "US"]],
  ])("%s → %j", (text, codes) => {
    expect(countriesInText(text).sort()).toEqual(codes);
  });

  it.each<[string, string[]]>([
    // Kept from round 0: the " or " split changes these answers (without it, "CO or Lebanon" is one part).
    ["Denver, CO or Lebanon, NH", ["US"]],
    ["San Francisco, CA; Toronto, Canada", ["CA", "US"]],
    ["Sydney, New South Wales, Australia", ["AU"]],
    // Still towns: first part of a place, or right after a state or a country.
    ["Lisbon, Portugal, Lebanon, NH", ["PT", "US"]],
    ["Austin, TX, Lebanon, NH", ["US"]],
    ["Canada, CA", ["CA"]],
    ["Germany, DE", ["DE"]],
  ])("%s → %j", (text, codes) => {
    expect(countriesInText(text).sort()).toEqual(codes);
  });

  // PR 2c round 2: an all-capitals abbreviation is never a town, so it never loses its country.
  it.each<[string, string[]]>([
    ["Remote (US, UK, DE)", ["GB", "US"]],
    ["UK, DE", ["GB"]],
    ["UK, CA", ["GB", "US"]],
    ["Remote (US, UK, CA)", ["GB", "US"]],
    ["U.K., CA", ["GB", "US"]],
    ["UAE, IN", ["AE"]],
    ["USA, NY", ["US"]],
    ["Peru, IN", ["US"]],
    ["Lebanon, NH", ["US"]],
  ])("%s → %j", (text, codes) => {
    expect(countriesInText(text).sort()).toEqual(codes);
  });
});

describe("countriesInText: postal codes that are also country codes", () => {
  it.each<[string, string[]]>([
    // Rule 2: a code that restates a country the place names is that country.
    ["Tel Aviv, IL, Israel", ["IL"]],
    ["Tirana, AL, Albania", ["AL"]],
    ["Libreville, GA, Gabon", ["GA"]],
    ["Munich, DE, Germany", ["DE"]],
    ["Toronto, ON, CA", ["CA"]],
    ["Toronto, ON, Canada", ["CA"]],
    // The common meaning of a bare code is unchanged.
    ["Chicago, IL", ["US"]],
    ["Huntsville, AL", ["US"]],
    ["San Diego, CA", ["US"]],
    ["Dover, DE", []],
  ])("%s → %j", (text, codes) => {
    expect(countriesInText(text).sort()).toEqual(codes);
  });
});

// Longest match wins among place names: a name that contains a country's name claims its words.
describe("countriesInText: place names that contain a country's name", () => {
  it.each<[string, string[]]>([
    ["Jersey City", ["US"]],
    ["Jersey Shore Medical Office", ["US"]],
    ["North Jersey", ["US"]],
    ["South Jersey Regional Office", ["US"]],
    ["New England Clinic", ["US"]],
    ["Remote - New England", ["US"]],
    ["Sydney, New South Wales", ["AU"]],
    ["New Holland Office", ["US"]],
    ["New Jersey", ["US"]],
    ["New Mexico", ["US"]],
    ["Papua New Guinea", ["PG"]],
    ["Equatorial Guinea", ["GQ"]],
    ["South Sudan", ["SS"]],
    ["Dominican Republic", ["DO"]],
    ["Niamey, Niger", ["NE"]],
    ["Lagos, Nigeria", ["NG"]],
    // The shorter names on their own are still the countries.
    ["St Helier, Jersey", ["JE"]],
    ["Cardiff, Wales", ["GB"]],
    ["Manchester, England", ["GB"]],
    ["Amsterdam, Holland", ["NL"]],
    ["Conakry, Guinea", ["GN"]],
  ])("%s → %j", (text, codes) => {
    expect(countriesInText(text).sort()).toEqual(codes);
  });

  it("the place-name list is not a structured country: countryCode ignores it", () => {
    expect(countryCode("New England")).toBeNull();
    expect(countryCode("Jersey City")).toBeNull();
  });
});

describe("normaliseLocation: text and structured address country", () => {
  it("text countries the address doesn't name are kept: a US address with 'Remote, US or Canada' keeps CA", () => {
    expect(normaliseLocation({ location: "Remote, US or Canada", addressCountry: "United States" }).countries).toEqual([
      "CA",
      "US",
    ]);
  });

  it("a facility name with a country inside, at a US address, is US only", () => {
    expect(normaliseLocation({ location: "Jersey Shore Surgical Center", addressCountry: "United States" }).countries).toEqual([
      "US",
    ]);
    expect(normaliseLocation({ location: "New England Orthopedic Center", addressCountry: "USA" }).countries).toEqual(["US"]);
  });

  it("secondary locations get the same rule", () => {
    const tags = normaliseLocation({
      location: "Lisbon, Portugal",
      addressCountry: "Portugal",
      secondary: [{ location: "Jersey City, NJ", addressCountry: "United States" }],
    });
    expect(tags.countries).toEqual(["PT", "US"]);
  });
});

describe("normaliseLocation: the reported case", () => {
  it("Jersey City, NJ with a US address is US only, so it fails a Europe filter", () => {
    const tags = normaliseLocation({ location: "Jersey City, NJ", addressCountry: "United States" });
    expect(tags).toEqual({ countries: ["US"], regions: ["US"] });
    expect(passesLocation(tags, expandLocationFilter([], ["Europe"]))).toBe(false);
  });
});

describe("regionsInText", () => {
  it.each<[string, string[]]>([
    ["Remote - European Union", ["EU"]],
    ["Remote | Worldwide", ["Worldwide"]],
    ["Remote (USA)", ["US"]],
    ["Remote (U.K.)", ["UK"]],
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
