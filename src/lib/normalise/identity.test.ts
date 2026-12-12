import { describe, expect, it } from "vitest";
import { companyNameFromJobUrl, dedupeKey, sha256Of } from "./identity";

describe("companyNameFromJobUrl", () => {
  it.each<[string, string | null]>([
    ["https://jobs.ashbyhq.com/Quillfeather/6bb6183f-fb24-41f1-9008-3e1bec424177", "Quillfeather"],
    ["https://jobs.ashbyhq.com/quillfeather/6bb6183f-fb24-41f1-9008-3e1bec424177", "quillfeather"],
    ["https://jobs.ashbyhq.com/Vale%20de%20Lumen/9f6fc241-9c81-4a4b-9b17-56b9d49a9912", "Vale de Lumen"],
    ["https://jobs.ashbyhq.com/Bad%E0%A4%A/123", "Bad%E0%A4%A"],
    ["https://jobs.ashbyhq.com/", null],
    ["not a url", null],
  ])("%s → %s", (url, expected) => {
    expect(companyNameFromJobUrl(url)).toBe(expected);
  });
});

describe("sha256Of", () => {
  it("is stable and hex", () => {
    expect(sha256Of(["a", 1, null])).toMatch(/^[0-9a-f]{64}$/);
    expect(sha256Of(["a", 1, null])).toBe(sha256Of(["a", 1, null]));
  });

  it("keeps field boundaries", () => {
    expect(sha256Of(["ab", "c"])).not.toBe(sha256Of(["a", "bc"]));
  });
});

describe("dedupeKey", () => {
  it("ignores whitespace and title case, so re-wrapped copies collapse", () => {
    expect(dedupeKey("acme", "Head of Sales", "Line one.\nLine two.")).toBe(
      dedupeKey("acme", "head of  sales ", "Line one. \n\n Line two."),
    );
  });

  it("differs by company, title or text", () => {
    const base = dedupeKey("acme", "Engineer", "Text");
    expect(dedupeKey("other", "Engineer", "Text")).not.toBe(base);
    expect(dedupeKey("acme", "Designer", "Text")).not.toBe(base);
    expect(dedupeKey("acme", "Engineer", "Other text")).not.toBe(base);
  });
});
