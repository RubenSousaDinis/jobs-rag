// The place a match uses: one decision, and what the filter and the ad's places make of it. PR 10q.
// Pure: no database, no model.

import { describe, expect, it } from "vitest";
import { factsText } from "../../rag/facts";
import { expandLocationFilter } from "../../normalise/regions";
import { decidePlace, filtersFor, listedPlaces, MAX_PLACES_NAMED, narrowsByHand, placeLine, type WorkPlace } from "./place";
import { factsOf } from "./retrieve";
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
      expect(facts).toContain(`The ad lists 27 places, and the job is open to people in each of them: Portugal, `);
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

describe("placeLine", () => {
  it("says the place and which regions it is in, from the filter's own table", () => {
    expect(placeLine({ from: "cv", country: "GB" })).toBe(
      "Where the person can work from: United Kingdom. United Kingdom is in Europe, EMEA (Europe, the Middle East and Africa); it is not in the European Union, United States, the Americas or Asia-Pacific (APAC).",
    );
    expect(placeLine({ from: "filters", countries: ["PT"], regions: ["UK"] })).toMatch(/^Where the person can work from: Portugal or United Kingdom\. Portugal is in the European Union, Europe, EMEA/);
    expect(placeLine({ from: "anywhere" })).toMatch(/anywhere/);
    expect(placeLine({ from: "no_country" })).toBeNull();
  });
});
