// PR 5n. Shapes taken from real Ashby fields (a primary `location` plus `secondaryLocations`),
// with synthetic values: the card's location text is only the primary location, while the filter
// also matches the secondary ones.
import { describe, expect, it } from "vitest";
import { locationLine } from "./location-line";

const germany = { countries: ["DE"], regions: [] };

describe("locationLine: the card's location, and what passed the location filter when the text doesn't show it", () => {
  it("a job based in one country and also open in the filter's country names the filter's country", () => {
    // location "Poland", secondary ["Portugal", "Ireland", "Germany"]
    const card = { location: "Poland", countries: ["DE", "IE", "PL", "PT"], regions: [] };
    expect(locationLine(card, germany)).toBe("Poland · also Germany");
  });

  it("a job based outside the region that is also open in a region containing the filter names the region", () => {
    // location "United States", secondary ["European Union", "United Kingdom"]
    const card = { location: "United States", countries: ["GB", "US"], regions: ["EU"] };
    expect(locationLine(card, germany)).toBe("United States · also EU");
  });

  it("a job tagged Worldwide by a secondary location says so", () => {
    const card = { location: "Canada", countries: ["CA"], regions: ["Worldwide"] };
    expect(locationLine(card, germany)).toBe("Canada · also Worldwide");
  });

  it("the text alone when it already shows why the job passed", () => {
    expect(locationLine({ location: "Berlin, Germany", countries: ["DE"], regions: [] }, germany)).toBe("Berlin, Germany");
    expect(locationLine({ location: "Remote - EU", countries: [], regions: ["EU"] }, germany)).toBe("Remote - EU");
  });

  it("the text alone with no location filter, or for an older service that sends no tags", () => {
    const card = { location: "Poland", countries: ["DE", "PL"], regions: [] };
    expect(locationLine(card, { countries: [], regions: [] })).toBe("Poland");
    expect(locationLine({ location: "Poland" }, germany)).toBe("Poland");
  });

  it("a region filter names the member countries that matched, at most three", () => {
    const card = { location: "Mexico", countries: ["BR", "DE", "ES", "FR", "MX", "PT"], regions: [] };
    expect(locationLine(card, { countries: [], regions: ["EU"] })).toBe("Mexico · also France, Germany, Portugal and 1 more");
  });
});
