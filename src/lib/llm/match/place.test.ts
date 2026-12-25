// The place a match uses: one decision, and what the filter and the ad's places make of it. PR 10q.
// Pure: no database, no model.

import { describe, expect, it } from "vitest";
import { factsText } from "../../rag/facts";
import { normaliseLocation } from "../../normalise/location";
import { expandLocationFilter, passesLocation } from "../../normalise/regions";
import { decidePlace, filtersFor, listedPlaces, MAX_PLACES_NAMED, narrowsByHand, placeLine, stillOpen, worldwideUnclear, type WorkPlace } from "./place";
import { factsOf, fuseJobs } from "./retrieve";
import { card } from "./test-support";

const cv = { from: "cv" } as const;
const PT: WorkPlace = { from: "cv", country: "PT" };

describe("decidePlace: one value, in one order", () => {
  it.each<[string, Parameters<typeof decidePlace>, WorkPlace]>([
    ["the CV's country", [cv, undefined, "PT"], { from: "cv", country: "PT" }],
    ["no country in the CV", [cv, undefined, null], { from: "no_country" }],
    ["a country picked, over the CV's", [{ from: "country", country: "DE" }, undefined, "PT"], { from: "choice", country: "DE" }],
    ["anywhere, over the CV's", [{ from: "anywhere" }, undefined, "PT"], { from: "anywhere" }],
    ["filters by hand, over the CV's", [cv, { countries: ["es"], regions: ["EU"] }, "PT"], { from: "filters", countries: ["ES"], regions: ["EU"] }],
    ["filters by hand, over a picked country", [{ from: "country", country: "DE" }, { regions: ["UK"] }, "PT"], { from: "filters", countries: [], regions: ["UK"] }],
    ["filters by hand, over anywhere", [{ from: "anywhere" }, { countries: ["ES"] }, null], { from: "filters", countries: ["ES"], regions: [] }],
    ["filters the search would drop are no filters", [cv, { countries: ["Spain"], regions: ["Mars"] }, "PT"], { from: "cv", country: "PT" }],
    ["other filters by hand leave the place alone", [cv, { workplace: ["remote"], countries: [], regions: [] }, "PT"], { from: "cv", country: "PT" }],
  ])("%s", (_n, args, expected) => {
    expect(decidePlace(...args)).toEqual(expected);
  });
});

describe("filtersFor", () => {
  it("adds the place and asks for ads with no place tag, keeping the visitor's other filters", () => {
    expect(filtersFor(PT, { workplace: ["remote"], countries: [], regions: [], includeUnknownLocation: false })).toEqual({ workplace: ["remote"], countries: ["PT"], regions: [], includeUnknownLocation: true });
    expect(filtersFor({ from: "filters", countries: ["ES"], regions: ["EU"] }, { countries: ["ES", "Mars"], regions: ["EU"] })).toEqual({ countries: ["ES"], regions: ["EU"], includeUnknownLocation: true });
  });

  it("leaves the filters as sent when nothing limits the place", () => {
    const filters = { workplace: ["remote"] };
    expect(filtersFor({ from: "anywhere" }, filters)).toBe(filters);
    expect(filtersFor({ from: "no_country" }, undefined)).toBeUndefined();
  });
});

describe("narrowsByHand", () => {
  it("any filter that narrows counts; empty lists and toggles alone don't", () => {
    expect(narrowsByHand(undefined)).toBe(false);
    expect(narrowsByHand({ workplace: [], includeNoSalary: true, salaryMinEur: null })).toBe(false);
    for (const f of [{ workplace: ["remote"] }, { companies: ["acme"] }, { salaryMinEur: 1 }, { postedWithinDays: 7 }, { countries: ["PT"] }, { regions: ["EU"] }, { functions: ["data"] }, { seniority: ["lead"] }, { employmentTypes: ["Intern"] }]) {
      expect(narrowsByHand(f)).toBe(true);
    }
  });
});

const EU_LIST = expandLocationFilter([], ["EU"])!.countries;

describe("every place an ad lists", () => {
  it("nothing to add when the location text names them all", () => {
    expect(listedPlaces({ location: "Lisbon, Portugal", countries: ["PT"], regions: [] }, PT)).toEqual([]);
    expect(factsOf(card(1), [])).toContain("The location is Lisbon, Portugal.");
  });

  it("the person's country is first and never cut, however long the list and wherever the ad has it", () => {
    for (const at of [0, 1, 13, EU_LIST.length - 1]) {
      const others = EU_LIST.filter((c) => c !== "PT");
      const countries = [...others.slice(0, at), "PT", ...others.slice(at)];
      const places = listedPlaces({ location: "Vilnius", countries, regions: [] }, PT);
      expect(places[0]).toBe("Portugal");
      expect(places).toHaveLength(countries.length);
      const facts = factsOf(card(1, { location: "Vilnius", countries }), places);
      expect(facts).toContain(`The ad lists 27 places: Portugal, `);
      expect(facts).toContain(`and ${27 - MAX_PLACES_NAMED} more. The first location it names is Vilnius.`);
      expect(facts).not.toContain("The location is");
    }
  });

  it("then the regions that contain it, then the rest; two tags for one place are one", () => {
    expect(listedPlaces({ location: "Remote", countries: ["US", "GB"], regions: ["US", "Europe"] }, { from: "choice", country: "GB" })).toEqual(["United Kingdom", "Europe", "United States"]);
  });

  it("one place the text doesn't name goes beside it", () => {
    expect(factsOf(card(1, { location: "Remote" }), listedPlaces({ location: "Remote", countries: ["US"], regions: [] }, null))).toContain("The location is Remote (United States).");
  });

  it("no tags, or tags this version doesn't know: the location alone", () => {
    expect(listedPlaces({ location: "Remote - Boise" }, PT)).toEqual([]);
    expect(listedPlaces({ location: "Remote", countries: ["ZZ"], regions: ["Moon"] }, PT)).toEqual([]);
  });

  it("the corpus's own facts passage is unchanged: the chunker never sets `places`", () => {
    expect(factsText({ title: "Engineer", company: "Acme", location: "Vilnius" })).toBe("Engineer is a job at Acme. The location is Vilnius.");
  });
});

const lives = (country: string): WorkPlace => ({ from: "cv", country });
const tagged = (location: string, countries: string[] = [], regions: string[] = ["Worldwide"]) => ({ location, countries, regions });

describe("a Worldwide tag read from \"Anywhere in X\" (CTO review, round 1)", () => {
  // The review's own examples: each was dropped, and the person can take it or may be able to.
  it.each<[string, string, string[]?, string[]?]>([
    ["PT", "Anywhere in Iberia"],
    ["PT", "Anywhere in the EEA"],
    ["PT", "Anywhere in the Eurozone"],
    ["PT", "Anywhere in Lisbon"],
    ["SE", "Anywhere in the Nordics"],
    ["DE", "Anywhere in DACH"],
    ["AE", "Anywhere in the Middle East"],
    ["NG", "Anywhere in Africa"],
    ["PT", "Anywhere across the globe"],
    ["PT", "Anywhere in the whole world"],
    ["PT", "Work from anywhere in your own time zone"],
    // The same mistake in other shapes.
    ["AE", "Anywhere in Asia", [], ["APAC", "Worldwide"]],
    ["TR", "Anywhere in Europe", [], ["Europe", "Worldwide"]],
    ["PR", "Anywhere in the United States", ["US"], ["US", "Worldwide"]],
    ["RE", "Anywhere in France", ["FR"]],
    ["RE", "Anywhere in the EU", [], ["EU", "Worldwide"]],
    ["US", "Anywhere in Georgia", ["GE"]],
    ["PT", "Anywhere in France or Iberia", ["FR"]],
    ["PT", "Anywhere in France | Worldwide", ["FR"]],
    ["PT", "Lisbon or Anywhere in France", ["FR"]],
    ["PT", "Anywhere in the world except France", ["FR"]],
  ])("%s keeps %j", (country, location, countries, regions) => {
    expect(stillOpen(tagged(location, countries, regions), lives(country))).toBe(true);
  });

  it.each<[string, string, string[], string[]?]>([
    ["GB", "Anywhere in France", ["FR"]],
    ["PT", "Remote - Anywhere in France, Belgium or Germany", ["BE", "DE", "FR"]],
    ["GB", "Work from anywhere within the EU", [], ["EU", "Worldwide"]],
    ["PT", "Anywhere in Latin America", [], ["Americas", "Worldwide"]],
    ["PT", "Anywhere in the United States of America (remote)", ["US"], ["US", "Worldwide"]],
    ["PT", "Anywhere in Bosnia and Herzegovina", ["BA"]],
  ])("%s drops %j: every place it names is known and none includes the person", (country, location, countries, regions) => {
    expect(stillOpen(tagged(location, countries, regions), lives(country))).toBe(false);
  });

  it("another tag that includes the person keeps the job", () => {
    expect(stillOpen(tagged("Anywhere in France, Belgium, Spain", ["BE", "ES", "FR"], ["EU", "Worldwide"]), PT)).toBe(true);
    expect(stillOpen(tagged("Anywhere in France", ["FR", "PT"]), PT)).toBe(true);
  });

  it("drops only for a place in force", () => {
    for (const place of [null, { from: "anywhere" }, { from: "no_country" }] as const) expect(stillOpen(tagged("Anywhere in France", ["FR"]), place)).toBe(true);
  });
});

// PR 2d: the same location with the tags of today's normaliser. The search has already left it out for
// Portugal; the match has nothing to correct, and says nothing about "anywhere".
describe("a row tagged again", () => {
  it.each(["Anywhere in France", "France - Anywhere", "Global HQ, France"])("%j", (location) => {
    const tags = normaliseLocation({ location });
    expect(tags).toEqual({ countries: ["FR"], regions: [] });
    expect(passesLocation(tags, expandLocationFilter(["PT"], []))).toBe(false);
    expect(worldwideUnclear({ location, ...tags })).toBe(false);
    expect(stillOpen({ location, ...tags }, { from: "cv", country: "FR" })).toBe(true);
  });
});

describe("the facts say what the ad lists, and never that the job is open there", () => {
  const facts = (location: string, countries: string[], regions: string[]) => fuseJobs([[card(1, { location, countries, regions })]], PT)[0]!.facts;

  it.each<[string, string[], string[]]>([
    ["Berlin", ["DE"], ["Worldwide"]], // its second location is "Anywhere in Germany"
    ["Anywhere (US)", ["US"], ["US", "Worldwide"]],
    ["US - Anywhere", ["US"], ["US", "Worldwide"]],
    ["Remote - Anywhere US", ["US"], ["US", "Worldwide"]],
    ["Anywhere, Canada", ["CA"], ["Worldwide"]],
    ["Global HQ, New York, NY", ["US"], ["Worldwide"]],
    ["Anywhere in Iberia", [], ["Worldwide"]],
  ])("%j: a Worldwide tag settles nothing, and the facts say so", (location, countries, regions) => {
    expect(worldwideUnclear({ location, countries, regions })).toBe(true);
    const text = facts(location, countries, regions);
    expect(text).not.toMatch(/open to|anywhere in the world/);
    expect(text).toContain('One of its locations uses a word like "anywhere" or "global", which may be limited to a place it names.');
  });

  it.each<[string, string[], string[]]>([
    ["Worldwide", ["US"], ["Worldwide"]],
    ["Remote - Global", ["GB"], ["UK", "Worldwide"]],
    ["Anywhere in the whole world", [], ["Worldwide"]],
    ["London, UK | Anywhere", ["GB"], ["UK", "Worldwide"]],
    ["Remote", [], ["Worldwide"]],
  ])("%j really is anywhere", (location, countries, regions) => {
    expect(worldwideUnclear({ location, countries, regions })).toBe(false);
    expect(facts(location, countries, regions)).not.toContain("may be limited");
  });

  it("no Worldwide tag: nothing to say about it", () => {
    expect(facts("Berlin", ["DE", "PT"], [])).toContain("The ad lists 2 places: Portugal, Germany. The first location it names is Berlin.");
    expect(facts("Berlin", ["DE", "PT"], [])).not.toContain("may be limited");
  });
});

describe("placeLine", () => {
  it("says the place and which regions it is in, from the filter's own table", () => {
    expect(placeLine({ from: "cv", country: "GB" })).toBe(
      "Where the person can work from: United Kingdom. United Kingdom is in Europe, EMEA (Europe, the Middle East and Africa); it is not in the European Union, United States, the Americas or Asia-Pacific (APAC).",
    );
    expect(placeLine({ from: "filters", countries: ["PT"], regions: ["UK"] })).toMatch(/^Where the person can work from: Portugal or United Kingdom\. Portugal is in the European Union, Europe, EMEA/);
    expect(placeLine({ from: "anywhere" })).toMatch(/anywhere/);
    expect(placeLine({ from: "no_country" })).toBeNull();
  });

  // The region table leaves territories out, and puts Turkey, Russia and Central Asia by convention:
  // it can say what they are in, not what they are not in.
  it.each(["PR", "RE", "TR", "RU", "KZ", "JE"])("%s: never says what it is not in", (country) => {
    expect(placeLine({ from: "choice", country })).not.toMatch(/not in/);
  });
  it("says what a territory is in, and nothing else", () => {
    expect(placeLine({ from: "cv", country: "PR" })).toBe("Where the person can work from: Puerto Rico. Puerto Rico is in the Americas.");
    expect(placeLine({ from: "cv", country: "KZ" })).toBe("Where the person can work from: Kazakhstan.");
  });
});
