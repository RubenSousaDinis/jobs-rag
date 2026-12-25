// PR 2d (#117): the Worldwide tag needs a location that really says anywhere. All strings are invented.

import { describe, expect, it } from "vitest";
import heldOut from "./anywhere-heldout.json";
import { normaliseLocation, regionsInText } from "./location";
import { expandLocationFilter, passesLocation } from "./regions";

const tags = (location: string, addressCountry: string | null = null, ...secondary: string[]) =>
  normaliseLocation({ location, addressCountry, secondary: secondary.map((l) => ({ location: l })) });

describe("a world word limited to places we know: no Worldwide tag, and the places are on the job", () => {
  it.each<[string, string[], string[]]>([
    // "anywhere" + a place, in the shapes job ads use.
    ["Anywhere in France", ["FR"], []],
    ["Anywhere in France, Belgium, Spain", ["BE", "ES", "FR"], []],
    ["Anywhere within the EU", [], ["EU"]],
    ["Anywhere in Latin America", [], ["Americas"]],
    ["Anywhere in the US or Canada", ["CA", "US"], ["US"]],
    ["Anywhere in Germany / Austria", ["AT", "DE"], []],
    ["Anywhere in Bosnia and Herzegovina", ["BA"], []],
    ["Work from anywhere in Spain", ["ES"], []],
    ["Anywhere (US)", ["US"], ["US"]],
    ["Anywhere, Canada", ["CA"], []],
    ["US - Anywhere", ["US"], ["US"]],
    ["U.S. (Remote, Anywhere)", ["US"], ["US"]],
    ["Remote - Anywhere US", ["US"], ["US"]],
    ["Remote | Anywhere in Italy", ["IT"], []],
    ["Lisbon | Anywhere in Germany", ["DE"], []],
    ["Anywhere (US, NY)", ["US"], ["US"]],
    // "global" that describes an office.
    ["Global HQ, New York, NY", ["US"], []],
    ["Worldwide Headquarters - Ireland", ["IE"], []],
  ])("%j → %j %j", (location, countries, regions) => {
    expect(tags(location)).toEqual({ countries, regions });
  });
});

describe("really anywhere, or not clear: the tag stays", () => {
  it.each([
    "Anywhere",
    "Remote - Worldwide",
    "Global (Remote)",
    "Anywhere in the world",
    "across the globe",
    "Remote, work from anywhere",
    // One of several places. Same known places as "US - Anywhere", another way of joining them.
    "London or anywhere",
    "Berlin | Worldwide",
    "US | Anywhere",
    "Anywhere/US",
    "US, Canada, Worldwide",
    "US, Canada, Anywhere",
    "Anywhere, US, UK",
    "US and anywhere",
    "Anywhere and US",
    "US + Anywhere",
    "Anywhere & US",
    "Germany - work from anywhere",
    "Anywhere in France, Worldwide",
    // "Worldwide" and "global" name the world: a place beside them is where the company sits.
    "Worldwide (HQ in London)",
    "Worldwide (HQ in Germany)",
    "Worldwide, preferably Europe",
    "Remote - Global, US hours",
    "Remote - Global (US)",
    // A place, or any other word, this repo doesn't know.
    "anywhere in your time zone",
    "Anywhere in Iberia",
    "Anywhere in Lisbon",
    "Anywhere in Germany, Austria or Iberia",
    "Anywhere in the EEA",
    "Anywhere in the Nordics",
    "Anywhere in DACH",
    "Anywhere in Benelux",
    "Anywhere (US hours)",
    "Global HQ",
    "Global HQ, Lisbon",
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
  ])("%j", (location) => {
    expect(tags(location).regions).toContain("Worldwide");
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

// 110 strings with labels (true: the tag stays), written before the rule by another agent, which saw
// the policy and not the code. The file is as it was written: a label we disagree with is named here.
describe("held-out strings", () => {
  const answers = (heldOut as [string, boolean][]).map(([location, keeps]) => ({ location, keeps, kept: tags(location).regions.includes("Worldwide") }));

  it("hides no job: every string that should keep the tag has it, but two", () => {
    expect(answers.filter((a) => a.keeps && !a.kept).map((a) => a.location)).toEqual([
      "Globally distributed", // about the team; it had no tag before this rule either
      "Flexible: anywhere in England", // the label is wrong: England is a name of GB in our table
    ]);
  });

  it("20 of the 54 limited ones lose the tag; the other 34 keep it, which is the cheap mistake", () => {
    expect(answers.filter((a) => !a.keeps && !a.kept)).toHaveLength(20);
    expect(answers.filter((a) => !a.keeps && a.kept)).toHaveLength(34);
  });
});
