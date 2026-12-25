// PR 2d (#117): the Worldwide tag needs a location that really says anywhere. All strings are invented.

import { describe, expect, it } from "vitest";
import heldOut from "./anywhere-heldout.json";
import heldOut2 from "./anywhere-heldout-2.json";
import { stillOpen, worldwideUnclear } from "../llm/match/place";
import { normaliseLocation, regionsInText } from "./location";
import { expandLocationFilter, passesLocation } from "./regions";

const tags = (location: string, addressCountry: string | null = null, ...secondary: string[]) =>
  normaliseLocation({ location, addressCountry, secondary: secondary.map((l) => ({ location: l })) });

describe("the whole location is one of the listed shapes: no Worldwide tag, and the places are on the job", () => {
  it.each<[string, string[], string[]]>([
    // anywhere [in | within | across] <places>
    ["Anywhere in France", ["FR"], []],
    ["Anywhere in France, Belgium, Spain", ["BE", "ES", "FR"], []],
    ["Anywhere within the EU", [], ["EU"]],
    ["Anywhere in Latin America", [], ["Americas"]],
    ["Anywhere in the US or Canada", ["CA", "US"], ["US"]],
    ["Anywhere in Germany / Austria", ["AT", "DE"], []],
    ["Anywhere in the UK & Ireland", ["GB", "IE"], ["UK"]],
    ["Anywhere in Bosnia and Herzegovina", ["BA"], []],
    ["Anywhere across Guinea-Bissau", ["GW"], []],
    ["Remote - Anywhere US", ["US"], ["US"]],
    ["Fully remote, anywhere in the U.S.", ["US"], ["US"]],
    ["Remote (anywhere in Italy)", ["IT"], []],
    ["Anywhere in Italy, 100% remote", ["IT"], []],
    ["Anywhere in Italy (remote)", ["IT"], []],
    ["  Anywhere\u00a0 in   France ", ["FR"], []],
    // anywhere (<places>)
    ["Anywhere (US)", ["US"], ["US"]],
    ["Remote anywhere [US, Canada]", ["CA", "US"], ["US"]],
    // one place in front, or one after a comma
    ["US - Anywhere", ["US"], ["US"]],
    ["USA – ANYWHERE", ["US"], ["US"]],
    ["South America (anywhere)", [], ["Americas"]],
    ["Anywhere, Canada", ["CA"], []],
    // an office
    ["Global HQ, New York, NY", ["US"], []],
    ["Global HQ in the UK", ["GB"], ["UK"]],
    ["Global HQ Ireland", ["IE"], []],
    ["Worldwide Headquarters - Ireland", ["IE"], []],
    // one town and the state or country it is in
    ["Global HQ, Austin, TX", ["US"], []],
    ["Global Headquarters - Austin, Texas", ["US"], []],
    ["Global HQ, London, UK", ["GB"], ["UK"]],
    ["Global Office [Dublin, Ireland]", ["IE"], []],
    ["Global HQ (Jersey City, NJ)", ["US"], []],
    ["Anywhere in Austin, TX", ["US"], []],
    ["Anywhere in Lebanon, NH", ["US"], []],
    ["Anywhere in Toronto, ON", ["CA"], []],
    ["Anywhere in Iberia, Spain", ["ES"], []],
  ])("%j → %j %j", (location, countries, regions) => {
    expect(tags(location)).toEqual({ countries, regions });
  });
});

describe("every other text with a world word keeps the tag", () => {
  it.each([
    "Anywhere",
    "Remote - Worldwide",
    "Global (Remote)",
    "Anywhere in the world",
    "Remote, work from anywhere",
    // The world is one of several options.
    "London or anywhere",
    "Berlin | Worldwide",
    "US | Anywhere",
    "Anywhere/US",
    "US, Canada, Worldwide",
    "US, Canada, Anywhere",
    "Anywhere, US, UK",
    "Anywhere, US and Canada",
    "Anywhere, UK or US",
    "US and anywhere",
    "Anywhere and US",
    "US + Anywhere",
    "Anywhere & US",
    "Germany - work from anywhere",
    "UK - remote anywhere",
    "US - Anywhere, remote",
    "Anywhere in France, Worldwide",
    "Anywhere in France or remote",
    "Anywhere in the US & remote",
    "Anywhere in the US/ remote",
    "Global Office Manager, US",
    "Remote anywhere, UK",
    "Remote (Anywhere), Germany",
    "US and/or Anywhere",
    "UK and/or remote anywhere",
    "US / or Anywhere",
    "US. Anywhere.",
    "Remote US. Remote anywhere.",
    "Remote: US, Canada. Anywhere",
    // "Worldwide" and "global" name the world: a place beside them is where the company sits.
    "Worldwide (HQ in London)",
    "Worldwide (HQ in Germany)",
    "Worldwide, preferably Europe",
    "Remote - Global, US hours",
    "Remote - Global (US)",
    // An office somewhere says nothing about a remote job.
    "Global HQ in France - remote anywhere",
    "Global HQ: US - remote anywhere",
    "Global HQ, US - remote",
    "UK (Global HQ) or Remote",
    "Fully remote, global HQ in the UK",
    // Words that carry meaning.
    "Remote anywhere, hybrid UK",
    "Anywhere (remote), US (hybrid)",
    "Anywhere (remote, US)",
    "Anywhere - US first",
    "Remote anywhere (US-first)",
    "Work from anywhere (Germany-based)",
    "Anywhere (US hours)",
    // Marks that turn the meaning round.
    "Anywhere [US ❌]",
    "Anywhere (US 🚫)",
    "Anywhere (-US)",
    "Anywhere (UK -US)",
    "Anywhere (US?)",
    // A place this repo doesn't know.
    "anywhere in your time zone",
    "Anywhere in Iberia",
    "Anywhere in Lisbon",
    "Anywhere in Germany, Austria or Iberia",
    "Anywhere in the EEA",
    "Anywhere in the Nordics",
    "Anywhere in DACH",
    "Anywhere in Benelux",
    "Global HQ",
    "Global HQ, Lisbon",
    // Not "<town>, <state or country>".
    "Anywhere in your time zone, US",
    "Anywhere in the world except Austin, TX",
    "Anywhere in Asia, Japan",
    "Anywhere in Georgia, Germany",
    "Anywhere in Remote, US",
    "Anywhere in Lisbon, Porto, Portugal",
    "Anywhere in Lisbon, Portugal, Iberia",
    "Anywhere (Austin, TX)",
    // Exclusions.
    "Anywhere except the US",
    "Anywhere outside the EU",
    "Anywhere (non-US)",
    "Worldwide excluding China",
    // The place has a second meaning, and the tags would hold only one of them.
    "Anywhere in Georgia",
    "Anywhere in Jersey",
    "Anywhere in Asia",
    "Anywhere (US, CA)",
    "Anywhere (IL)",
    "Anywhere (US, IN)",
    "Global HQ, San Francisco, CA",
  ])("%j", (location) => {
    expect(tags(location).regions).toContain("Worldwide");
  });
});

describe("the only words added to the tag: across or around the world", () => {
  it.each(["across the globe", "Remote, around the world", "Berlin | Across the entire world"])("%j gets it", (location) => {
    expect(tags(location).regions).toContain("Worldwide");
  });
  it.each(["World", "Globe", "Hybrid (world)", "Remote globally", "Globally distributed", "Offices across the globe"])("%j does not", (location) => {
    expect(tags(location).regions).toEqual([]);
  });
});

describe("long texts", () => {
  it("past 200 characters nothing is read, and the tag stays", () => {
    const list = (n: number) => `Anywhere in ${Array(n).fill("France").join(", ")}`;
    expect(tags(list(20)).regions).toEqual([]);
    expect(tags(list(30)).regions).toEqual(["Worldwide"]);
  });

  // With one of the collapses gone this takes seconds at 200,000 characters: the time grows with the
  // square of the length. The limit is far from both sides, so a slow machine doesn't fail it.
  it("a run of 200,000 spaces costs milliseconds, here and in the match", () => {
    const location = `Anywhere in${" ".repeat(200_000)}US`;
    const start = performance.now();
    expect(tags(location)).toEqual({ countries: ["US"], regions: ["US"] });
    expect(worldwideUnclear({ location, countries: ["US"], regions: ["US", "Worldwide"] })).toBe(true);
    expect(stillOpen({ location, countries: ["US"], regions: ["US", "Worldwide"] }, { from: "cv", country: "PT" })).toBe(false);
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});

describe("decided per location", () => {
  it("a limited location beside one that really is worldwide", () => {
    expect(tags("Anywhere in France", "France", "Worldwide")).toEqual({ countries: ["FR"], regions: ["Worldwide"] });
    expect(tags("Remote - Global", null, "Anywhere in France").regions).toEqual(["Worldwide"]);
  });

  it("a second location limited to a place does not make the job worldwide", () => {
    expect(tags("Paris, France", "France", "Anywhere in France")).toEqual({ countries: ["FR"], regions: [] });
  });

  it("the structured country field is read by the same rule", () => {
    expect(tags("Remote", "Worldwide").regions).toEqual(["Worldwide"]);
    expect(tags("Remote", "Anywhere in the EU").regions).toEqual(["EU"]);
  });

  it("the reported case: 'Anywhere in France' passes a filter for France and not one for Portugal", () => {
    const job = tags("Anywhere in France", "France");
    expect(passesLocation(job, expandLocationFilter(["FR"], []))).toBe(true);
    expect(passesLocation(job, expandLocationFilter(["PT"], []))).toBe(false);
  });
});

it("regionsInText still reports the words themselves: residence.ts and the match read it that way", () => {
  expect(regionsInText("Anywhere in France")).toEqual(["Worldwide"]);
  expect(regionsInText("across the globe")).toEqual([]);
});

// Strings with labels (true: the tag stays), written by agents that saw the policy and not the code: 110
// before the first version of the rule, 60 after it was rewritten. The files are as they were written.
describe.each([
  // About the team, not the job: it had no tag before this rule either.
  ["anywhere-heldout.json", heldOut, ["Globally distributed"]],
  ["anywhere-heldout-2.json", heldOut2, []],
])("held-out strings: %s", (file, strings, untagged) => {
  const answers = (strings as [string, boolean][]).map(([location, keeps]) => ({ location, keeps, kept: tags(location).regions.includes("Worldwide") }));

  // The expensive mistake. Add your own strings to a file and this is the test to read.
  it("no string that should keep the tag loses it", () => {
    expect(answers.filter((a) => a.keeps && !a.kept).map((a) => a.location)).toEqual(untagged);
  });

  it("prints the score, and how many limited ones keep the tag: the cheap mistake", () => {
    const limited = answers.filter((a) => !a.keeps);
    const right = answers.filter((a) => a.keeps === a.kept).length;
    console.info(`${file}: ${right} of ${answers.length} match; ${limited.filter((a) => a.kept).length} of ${limited.length} limited ones keep the tag`);
    expect(limited.some((a) => !a.kept)).toBe(true);
  });
});
