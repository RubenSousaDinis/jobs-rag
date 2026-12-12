import { describe, expect, it } from "vitest";
import { boardCompanyName, prettifyCompanyName } from "./company-name";

describe("prettifyCompanyName", () => {
  it.each<[string, string]>([
    // All lowercase, or uses - / _: split and capitalise each word.
    ["fira-health", "Fira Health"],
    ["united-talent-agency", "United Talent Agency"],
    ["ashby", "Ashby"],
    ["gooddata", "Gooddata"],
    ["acme_corp", "Acme Corp"],
    ["acme--corp_", "Acme Corp"],
    ["openAI_labs", "OpenAI Labs"],
    ["Fira-Health", "Fira Health"],
    ["vale de lumen", "Vale De Lumen"],
    ["1password", "1password"],
    // Mixed case with no separator: kept as published.
    ["Quillfeather", "Quillfeather"],
    ["Vale de Lumen", "Vale de Lumen"],
    ["OpenSesame", "OpenSesame"],
    ["ClassDojo", "ClassDojo"],
    ["  Quillfeather ", "Quillfeather"],
  ])("%s → %s", (segment, expected) => {
    expect(prettifyCompanyName(segment)).toBe(expected);
  });

  it("is idempotent", () => {
    for (const s of ["fira-health", "Quillfeather", "acme_corp", "vale de lumen"]) {
      expect(prettifyCompanyName(prettifyCompanyName(s))).toBe(prettifyCompanyName(s));
    }
  });
});

describe("boardCompanyName", () => {
  const url = (segment: string) => `https://jobs.ashbyhq.com/${segment}/6bb6183f-fb24-41f1-9008-3e1bec424177`;

  it.each<[string, string[], string, string]>([
    ["one segment", [url("fira-health"), url("fira-health")], "fira-health", "Fira Health"],
    ["the most common segment wins", [url("Acme"), url("acme"), url("acme")], "acme", "Acme"],
    ["a tie goes to the alphabetically first", [url("beta"), url("Alpha")], "x", "Alpha"],
    ["URL-encoded spaces", [url("Vale%20de%20Lumen")], "vale-de-lumen", "Vale de Lumen"],
    ["no jobs: the slug, prettified", [], "hollow-pine", "Hollow Pine"],
    ["no usable URL: the slug", ["not a url"], "acme", "Acme"],
  ])("%s", (_, urls, slug, expected) => {
    expect(boardCompanyName(urls, slug)).toBe(expected);
  });

  it("does not depend on job order", () => {
    const urls = [url("beta"), url("alpha"), url("beta"), url("alpha")];
    expect(boardCompanyName(urls, "x")).toBe(boardCompanyName([...urls].reverse(), "x"));
  });
});
